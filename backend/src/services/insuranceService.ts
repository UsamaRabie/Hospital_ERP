import mongoose from 'mongoose';
import InsuranceCompany, { IInsuranceCompanyDocument } from '../models/InsuranceCompany';
import InsurancePlan, { IInsurancePlanDocument } from '../models/InsurancePlan';
import InsurancePolicy, { IInsurancePolicyDocument } from '../models/InsurancePolicy';
import Eligibility, { IEligibilityDocument } from '../models/Eligibility';
import InsuranceClaim, { IInsuranceClaimDocument } from '../models/InsuranceClaim';
import Patient from '../models/Patient';
import { AppError } from './invoiceService';
import { logAudit } from './auditService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { round2 } from './billingMath';
import { nextClaimNumber } from './counterService';
import {
  isPolicyActive,
  computeClaimTotals,
  validateDecisionMath,
  type ClaimLineInput,
} from './insuranceMath';
import { attachPatientNames } from '../utils/patientNames';

interface AuditContext {
  userId: string;
  req?: any;
}

function logInsuranceAudit(ctx: AuditContext, entry: { action: string; resource: string; resourceId?: string; metadata?: Record<string, any> }) {
  if (!ctx.req) return;
  logAudit(ctx.req, entry).catch(() => {});
}

/* ──────────────────────── COMPANY CRUD ──────────────────────── */

export async function createCompany(
  input: { name: string; licenseNumber?: string; contactName?: string; phone?: string; email?: string; address?: string; notes?: string },
  audit: AuditContext
): Promise<IInsuranceCompanyDocument> {
  const existing = await InsuranceCompany.findOne({ name: input.name }).lean();
  if (existing) {
    throw new AppError(409, 'اسم شركة التأمين مسجل مسبقاً', 'DUPLICATE_COMPANY_NAME');
  }

  const company = await InsuranceCompany.create(input);

  logInsuranceAudit(audit, {
    action: 'insurance.company.created',
    resource: 'InsuranceCompany',
    resourceId: String(company._id),
    metadata: { name: company.name },
  });

  return company;
}

export async function listCompanies(filters: {
  isActive?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const { page, limit, skip } = parsePagination({ page: filters.page, limit: filters.limit });

  const query: Record<string, any> = {};
  if (filters.isActive !== undefined) query.isActive = filters.isActive;
  if (filters.search) {
    const re = new RegExp(filters.search, 'i');
    query.$or = [{ name: re }, { contactName: re }, { email: re }];
  }

  const [data, total] = await Promise.all([
    InsuranceCompany.find(query).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    InsuranceCompany.countDocuments(query),
  ]);

  return { data, pagination: paginationMeta({ page, limit, skip }, total) };
}

export async function getCompany(id: string): Promise<IInsuranceCompanyDocument> {
  const company = await InsuranceCompany.findById(id);
  if (!company) throw new AppError(404, 'شركة التأمين غير موجودة', 'COMPANY_NOT_FOUND');
  return company;
}

export async function updateCompany(
  id: string,
  update: Partial<Pick<IInsuranceCompanyDocument, 'name' | 'licenseNumber' | 'contactName' | 'phone' | 'email' | 'address' | 'isActive' | 'notes'>>
): Promise<IInsuranceCompanyDocument> {
  const allowed: string[] = ['name', 'licenseNumber', 'contactName', 'phone', 'email', 'address', 'isActive', 'notes'];
  const safeUpdate: Record<string, any> = {};
  for (const key of allowed) {
    if ((update as any)[key] !== undefined) {
      safeUpdate[key] = (update as any)[key];
    }
  }

  if (safeUpdate.name) {
    const dup = await InsuranceCompany.findOne({ name: safeUpdate.name, _id: { $ne: id } }).lean();
    if (dup) throw new AppError(409, 'اسم شركة التأمين مسجل مسبقاً', 'DUPLICATE_COMPANY_NAME');
  }

  const company = await InsuranceCompany.findByIdAndUpdate(id, safeUpdate, { new: true, runValidators: true });
  if (!company) throw new AppError(404, 'شركة التأمين غير موجودة', 'COMPANY_NOT_FOUND');
  return company;
}

export async function toggleCompanyActive(id: string, isActive: boolean): Promise<IInsuranceCompanyDocument> {
  const company = await InsuranceCompany.findByIdAndUpdate(id, { isActive }, { new: true, runValidators: true });
  if (!company) throw new AppError(404, 'شركة التأمين غير موجودة', 'COMPANY_NOT_FOUND');
  return company;
}

export async function getCompanyStats(id: string): Promise<{ company: IInsuranceCompanyDocument; stats: { activePlans: number; activePolicies: number; submittedClaims: number; totalClaimedAmount: number } }> {
  const company = await InsuranceCompany.findById(id);
  if (!company) throw new AppError(404, 'شركة التأمين غير موجودة', 'COMPANY_NOT_FOUND');

  const planQuery = { insurer: id, isActive: true };
  const policyQuery = { insurer: id, status: 'active' };

  const [activePlans, activePolicies] = await Promise.all([
    InsurancePlan.countDocuments(planQuery),
    InsurancePolicy.countDocuments(policyQuery),
  ]);

  const activePolicyIds = await InsurancePolicy.find({ insurer: id }).select('_id').lean();
  const policyIds = activePolicyIds.map((p) => p._id);

  const claimAgg = await InsuranceClaim.aggregate([
    { $match: { policy: { $in: policyIds }, status: { $nin: ['draft', 'cancelled'] } } },
    {
      $group: {
        _id: null,
        submittedClaims: { $sum: 1 },
        totalClaimedAmount: { $sum: '$totals.totalBilled' },
      },
    },
  ]);

  return {
    company,
    stats: {
      activePlans,
      activePolicies,
      submittedClaims: claimAgg[0]?.submittedClaims ?? 0,
      totalClaimedAmount: round2(claimAgg[0]?.totalClaimedAmount ?? 0),
    },
  };
}

/* ──────────────────────── PLAN CRUD ──────────────────────── */

export async function createPlan(
  input: {
    insurer: string;
    name: string;
    code: string;
    planType?: 'basic' | 'standard' | 'premium' | 'corporate';
    coveragePercent?: number;
    annualLimit?: number;
    visitLimit?: number;
    deductible?: number;
    copay?: number;
    notes?: string;
  },
  audit: AuditContext
): Promise<IInsurancePlanDocument> {
  const insurer = await InsuranceCompany.findById(input.insurer);
  if (!insurer) throw new AppError(404, 'شركة التأمين غير موجودة', 'INSURER_NOT_FOUND');

  const dup = await InsurancePlan.findOne({ insurer: input.insurer, code: input.code }).lean();
  if (dup) throw new AppError(409, 'رمز الخطة مسجل مسبقاً لهذه الشركة', 'DUPLICATE_PLAN_CODE');

  if (input.coveragePercent !== undefined && (input.coveragePercent < 0 || input.coveragePercent > 100)) {
    throw new AppError(400, 'نسبة التغطية يجب أن تكون بين 0 و 100', 'INVALID_COVERAGE_PERCENT');
  }

  const plan = await InsurancePlan.create(input);

  logInsuranceAudit(audit, {
    action: 'insurance.plan.created',
    resource: 'InsurancePlan',
    resourceId: String(plan._id),
    metadata: { name: plan.name, insurer: input.insurer },
  });

  return plan;
}

export async function listPlans(filters: {
  insurer?: string;
  planType?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
}) {
  const { page, limit, skip } = parsePagination({ page: filters.page, limit: filters.limit });

  const query: Record<string, any> = {};
  if (filters.insurer) query.insurer = filters.insurer;
  if (filters.planType) query.planType = filters.planType;
  if (filters.isActive !== undefined) query.isActive = filters.isActive;

  const [data, total] = await Promise.all([
    InsurancePlan.find(query).populate('insurer', 'name code').sort({ name: 1 }).skip(skip).limit(limit).lean(),
    InsurancePlan.countDocuments(query),
  ]);

  return { data, pagination: paginationMeta({ page, limit, skip }, total) };
}

export async function getPlan(id: string): Promise<IInsurancePlanDocument> {
  const plan = await InsurancePlan.findById(id).populate('insurer', 'name code');
  if (!plan) throw new AppError(404, 'خطة التأمين غير موجودة', 'PLAN_NOT_FOUND');
  return plan;
}

export async function updatePlan(
  id: string,
  update: Partial<Pick<IInsurancePlanDocument, 'name' | 'planType' | 'coveragePercent' | 'annualLimit' | 'visitLimit' | 'deductible' | 'copay' | 'isActive' | 'notes'>>
): Promise<IInsurancePlanDocument> {
  const allowed: string[] = ['name', 'planType', 'coveragePercent', 'annualLimit', 'visitLimit', 'deductible', 'copay', 'isActive', 'notes'];
  const safeUpdate: Record<string, any> = {};
  for (const key of allowed) {
    if ((update as any)[key] !== undefined) {
      safeUpdate[key] = (update as any)[key];
    }
  }

  if (safeUpdate.coveragePercent !== undefined && (safeUpdate.coveragePercent < 0 || safeUpdate.coveragePercent > 100)) {
    throw new AppError(400, 'نسبة التغطية يجب أن تكون بين 0 و 100', 'INVALID_COVERAGE_PERCENT');
  }

  const plan = await InsurancePlan.findByIdAndUpdate(id, safeUpdate, { new: true, runValidators: true });
  if (!plan) throw new AppError(404, 'خطة التأمين غير موجودة', 'PLAN_NOT_FOUND');
  return plan;
}

export async function togglePlanActive(id: string, isActive: boolean): Promise<IInsurancePlanDocument> {
  const plan = await InsurancePlan.findByIdAndUpdate(id, { isActive }, { new: true, runValidators: true });
  if (!plan) throw new AppError(404, 'خطة التأمين غير موجودة', 'PLAN_NOT_FOUND');
  return plan;
}

/* ──────────────────────── POLICY CRUD ──────────────────────── */

export async function createPolicy(
  input: {
    patient: string;
    insurer: string;
    plan: string;
    memberNumber: string;
    policyNumber?: string;
    holderName: string;
    holderNationalId?: string;
    relationship?: 'self' | 'spouse' | 'child' | 'parent' | 'other';
    effectiveFrom: Date | string;
    effectiveTo: Date | string;
    coveragePercent?: number;
    copay?: number;
    priority?: number;
    notes?: string;
  },
  audit: AuditContext
): Promise<IInsurancePolicyDocument> {
  const [patientExists, insurerExists, planExists] = await Promise.all([
    mongoose.model('Patient').countDocuments({ _id: input.patient }),
    InsuranceCompany.countDocuments({ _id: input.insurer }),
    InsurancePlan.countDocuments({ _id: input.plan }),
  ]);

  if (!patientExists) throw new AppError(404, 'المريض غير موجود', 'PATIENT_NOT_FOUND');
  if (!insurerExists) throw new AppError(404, 'شركة التأمين غير موجودة', 'INSURER_NOT_FOUND');
  if (!planExists) throw new AppError(404, 'خطة التأمين غير موجودة', 'PLAN_NOT_FOUND');

  const from = new Date(input.effectiveFrom);
  const to = new Date(input.effectiveTo);
  if (isNaN(from.getTime()) || isNaN(to.getTime())) {
    throw new AppError(400, 'تواريخ السريان غير صالحة', 'INVALID_DATES');
  }
  if (from >= to) {
    throw new AppError(400, 'تاريخ البداية يجب أن يسبق تاريخ النهاية', 'DATE_RANGE_INVALID');
  }

  let status: IInsurancePolicyDocument['status'] = 'active';
  const now = new Date();
  if (now > to) status = 'expired';
  else if (now < from) status = 'active'; // future-dated but valid

  const policy = await InsurancePlan.findById(input.plan).then(async (planDoc) => {
    const policyData: Record<string, any> = {
      patient: input.patient,
      insurer: input.insurer,
      plan: input.plan,
      memberNumber: input.memberNumber,
      policyNumber: input.policyNumber,
      holderName: input.holderName,
      holderNationalId: input.holderNationalId,
      relationship: input.relationship ?? 'self',
      effectiveFrom: from,
      effectiveTo: to,
      status,
      coveragePercent: input.coveragePercent ?? planDoc?.coveragePercent,
      copay: input.copay ?? planDoc?.copay,
      priority: input.priority ?? 1,
      notes: input.notes,
    };
    return InsurancePolicy.create(policyData);
  });

  logInsuranceAudit(audit, {
    action: 'insurance.policy.created',
    resource: 'InsurancePolicy',
    resourceId: String(policy._id),
    metadata: { patient: input.patient, insurer: input.insurer, memberNumber: input.memberNumber },
  });

  return policy;
}

export async function listPolicies(filters: {
  patient?: string;
  insurer?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const { page, limit, skip } = parsePagination({ page: filters.page, limit: filters.limit });

  const query: Record<string, any> = {};
  if (filters.patient) query.patient = filters.patient;
  if (filters.insurer) query.insurer = filters.insurer;
  if (filters.status) query.status = filters.status;

  const [data, total] = await Promise.all([
    InsurancePolicy.find(query)
      /* Patient carries no name of its own: the name lives on the linked user
       record, so populate through it instead of selecting fields that do not
       exist on Patient (which returned a bare _id and left every insurance
       screen's patient column blank). */
      .populate({ path: 'patient', select: 'user mrn', populate: { path: 'user', select: 'name phone' } })
      .populate('insurer', 'name code')
      .populate('plan', 'name code planType')
      .sort({ priority: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    InsurancePolicy.countDocuments(query),
  ]);

  return { data, pagination: paginationMeta({ page, limit, skip }, total) };
}

export async function getPolicy(id: string): Promise<IInsurancePolicyDocument> {
  const policy = await InsurancePolicy.findById(id)
    /* Patient carries no name of its own: the name lives on the linked user
       record, so populate through it instead of selecting fields that do not
       exist on Patient (which returned a bare _id and left every insurance
       screen's patient column blank). */
      .populate({ path: 'patient', select: 'user mrn', populate: { path: 'user', select: 'name phone' } })
    .populate('insurer', 'name code')
    .populate('plan', 'name code planType coveragePercent');
  if (!policy) throw new AppError(404, 'بوليصة التأمين غير موجودة', 'POLICY_NOT_FOUND');
  return policy;
}

export async function updatePolicy(
  id: string,
  update: Partial<Pick<IInsurancePolicyDocument, 'memberNumber' | 'policyNumber' | 'holderName' | 'holderNationalId' | 'relationship' | 'effectiveFrom' | 'effectiveTo' | 'coveragePercent' | 'copay' | 'priority' | 'notes' | 'status'>>
): Promise<IInsurancePolicyDocument> {
  const allowed: string[] = ['memberNumber', 'policyNumber', 'holderName', 'holderNationalId', 'relationship', 'effectiveFrom', 'effectiveTo', 'coveragePercent', 'copay', 'priority', 'notes', 'status'];
  const safeUpdate: Record<string, any> = {};
  for (const key of allowed) {
    if ((update as any)[key] !== undefined) {
      safeUpdate[key] = (update as any)[key];
    }
  }

  if (safeUpdate.effectiveFrom || safeUpdate.effectiveTo) {
    const existing = await InsurancePolicy.findById(id);
    if (!existing) throw new AppError(404, 'بوليصة التأمين غير موجودة', 'POLICY_NOT_FOUND');

    const from = new Date(safeUpdate.effectiveFrom ?? existing.effectiveFrom);
    const to = new Date(safeUpdate.effectiveTo ?? existing.effectiveTo);
    if (from >= to) {
      throw new AppError(400, 'تاريخ البداية يجب أن يسبق تاريخ النهاية', 'DATE_RANGE_INVALID');
    }
  }

  const policy = await InsurancePolicy.findByIdAndUpdate(id, safeUpdate, { new: true, runValidators: true });
  if (!policy) throw new AppError(404, 'بوليصة التأمين غير موجودة', 'POLICY_NOT_FOUND');
  return policy;
}

export async function getPatientPolicies(patientId: string): Promise<IInsurancePolicyDocument[]> {
  const policies = await InsurancePolicy.find({ patient: patientId, status: 'active' })
    .populate('insurer', 'name code')
    .populate('plan', 'name code coveragePercent')
    .sort({ priority: 1 })
    .lean() as unknown as IInsurancePolicyDocument[];
  return policies;
}

/* ──────────────────────── ELIGIBILITY ──────────────────────── */

export async function checkEligibility(
  input: {
    patientId: string;
    policyId: string;
    checkedBy: string;
    status?: 'eligible' | 'not_eligible' | 'expired' | 'unknown';
    notes?: string;
  },
  audit: AuditContext
): Promise<IEligibilityDocument> {
  const [patientExists, policy] = await Promise.all([
    mongoose.model('Patient').countDocuments({ _id: input.patientId }),
    InsurancePolicy.findById(input.policyId),
  ]);

  if (!patientExists) throw new AppError(404, 'المريض غير موجود', 'PATIENT_NOT_FOUND');
  if (!policy) throw new AppError(404, 'بوليصة التأمين غير موجودة', 'POLICY_NOT_FOUND');

  if (String(policy.patient) !== input.patientId) {
    throw new AppError(400, 'البوليصة لا تنتمي لهذا المريض', 'POLICY_PATIENT_MISMATCH');
  }

  let computedStatus = input.status;
  if (!computedStatus) {
    if (!isPolicyActive(policy)) {
      computedStatus = 'expired';
    } else {
      computedStatus = 'eligible';
    }
  }

  // If policy expired, force status
  if (!isPolicyActive(policy) && computedStatus === 'eligible') {
    computedStatus = 'expired';
  }

  // Auto-expire policy document if needed
  if (computedStatus === 'expired' && policy.status === 'active') {
    await InsurancePolicy.findByIdAndUpdate(policy._id, { status: 'expired' });
  }

  const eligibility = await Eligibility.create({
    patient: input.patientId,
    policy: input.policyId,
    checkedBy: input.checkedBy,
    status: computedStatus,
    source: 'internal',
    notes: input.notes,
  });

  logInsuranceAudit(audit, {
    action: 'insurance.eligibility.checked',
    resource: 'Eligibility',
    resourceId: String(eligibility._id),
    metadata: { patient: input.patientId, policy: input.policyId, status: computedStatus },
  });

  return eligibility;
}

export async function getLatestEligibility(patientId: string, policyId: string): Promise<IEligibilityDocument | null> {
  const eligibility = await Eligibility.findOne({ patient: patientId, policy: policyId })
    .sort({ checkedAt: -1 })
    .lean() as unknown as IEligibilityDocument | null;
  return eligibility;
}

export async function listEligibilities(filters: {
  patient?: string;
  policy?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const { page, limit, skip } = parsePagination({ page: filters.page, limit: filters.limit });

  const query: Record<string, any> = {};
  if (filters.patient) query.patient = filters.patient;
  if (filters.policy) query.policy = filters.policy;
  if (filters.status) query.status = filters.status;

  const [data, total] = await Promise.all([
    Eligibility.find(query)
      /* Patient carries no name of its own: the name lives on the linked user
       record, so populate through it instead of selecting fields that do not
       exist on Patient (which returned a bare _id and left every insurance
       screen's patient column blank). */
      .populate({ path: 'patient', select: 'user mrn', populate: { path: 'user', select: 'name phone' } })
      .populate('policy', 'memberNumber')
      .sort({ checkedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Eligibility.countDocuments(query),
  ]);

  return { data, pagination: paginationMeta({ page, limit, skip }, total) };
}

/* ──────────────────────── CLAIM LIFECYCLE ──────────────────────── */

function buildClaimLines(
  rawLines: Array<{
    lineType: string;
    descriptionSnapshot: string;
    codeSnapshot?: string;
    quantity: number;
    unitPrice: number;
    sourceRef?: string;
    sourceModel?: string;
  }>
) {
  return rawLines.map((l) => ({
    lineType: l.lineType,
    sourceRef: l.sourceRef ? new mongoose.Types.ObjectId(l.sourceRef) : undefined,
    sourceModel: l.sourceModel,
    descriptionSnapshot: l.descriptionSnapshot,
    codeSnapshot: l.codeSnapshot,
    quantity: l.quantity,
    unitPrice: round2(l.unitPrice),
    grossAmount: round2(l.quantity * l.unitPrice),
    requestedAmount: round2(l.quantity * l.unitPrice),
    approvedAmount: 0,
    rejectedAmount: 0,
    patientAmount: 0,
    lineStatus: 'pending' as const,
  }));
}

export async function createClaim(
  input: {
    patientId: string;
    policyId: string;
    appointmentId?: string;
    visitId?: string;
    eligibilityId?: string;
    lines: Array<{
      lineType: string;
      descriptionSnapshot: string;
      codeSnapshot?: string;
      quantity: number;
      unitPrice: number;
      sourceRef?: string;
      sourceModel?: string;
    }>;
    diagnosisCodes?: string[];
    notes?: string;
  },
  audit: AuditContext
): Promise<IInsuranceClaimDocument> {
  if (!input.lines.length) {
    throw new AppError(400, 'المطالبة يجب أن تحتوي على سطر واحد على الأقل', 'NO_LINES');
  }

  const [patientExists, policy] = await Promise.all([
    mongoose.model('Patient').countDocuments({ _id: input.patientId }),
    InsurancePolicy.findById(input.policyId),
  ]);

  if (!patientExists) throw new AppError(404, 'المريض غير موجود', 'PATIENT_NOT_FOUND');
  if (!policy) throw new AppError(404, 'بوليصة التأمين غير موجودة', 'POLICY_NOT_FOUND');
  if (!isPolicyActive(policy)) {
    throw new AppError(400, 'بوليصة التأمين غير نشطة', 'POLICY_INACTIVE');
  }

  // Verify eligibility if provided
  if (input.eligibilityId) {
    const elig = await Eligibility.findById(input.eligibilityId);
    if (!elig) throw new AppError(404, 'سجل الأهلية غير موجود', 'ELIGIBILITY_NOT_FOUND');
    if (elig.status !== 'eligible') {
      throw new AppError(400, 'المريض غير مؤهل وفقاً لسجل الأهلية', 'NOT_ELIGIBLE');
    }
  }

  // Idempotency checks
  if (input.appointmentId) {
    const existing = await InsuranceClaim.findOne({
      appointment: input.appointmentId,
      status: { $ne: 'cancelled' },
    }).select('claimNumber');
    if (existing) {
      return existing as any;
    }
  }
  if (input.visitId) {
    const existing = await InsuranceClaim.findOne({
      visit: input.visitId,
      status: { $ne: 'cancelled' },
    }).select('claimNumber');
    if (existing) {
      return existing as any;
    }
  }

  const claimNumber = await nextClaimNumber();
  const lines = buildClaimLines(input.lines);
  const totals = computeClaimTotals(lines as ClaimLineInput[]);

  const claim = await InsuranceClaim.create({
    claimNumber,
    patient: input.patientId,
    policy: input.policyId,
    eligibility: input.eligibilityId,
    appointment: input.appointmentId,
    visit: input.visitId,
    lines,
    totals,
    diagnosisCodes: input.diagnosisCodes ?? [],
    notes: input.notes,
    status: 'draft',
    serviceFrom: input.lines[0] ? new Date() : undefined,
    serviceTo: new Date(),
  });

  logInsuranceAudit(audit, {
    action: 'insurance.claim.created',
    resource: 'InsuranceClaim',
    resourceId: String(claim._id),
    metadata: { claimNumber, patient: input.patientId, policy: input.policyId, totalBilled: totals.totalBilled },
  });

  return claim;
}

export async function updateClaimDraft(
  id: string,
  update: {
    lines?: Array<{
      lineType: string;
      descriptionSnapshot: string;
      codeSnapshot?: string;
      quantity: number;
      unitPrice: number;
      sourceRef?: string;
      sourceModel?: string;
    }>;
    diagnosisCodes?: string[];
    notes?: string;
    serviceFrom?: Date | string;
    serviceTo?: Date | string;
  },
  audit: AuditContext
): Promise<IInsuranceClaimDocument> {
  const claim = await InsuranceClaim.findById(id);
  if (!claim) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');
  if (claim.status !== 'draft') {
    throw new AppError(400, 'يمكن تعديل المطالبة في حالة المسودة فقط', 'CLAIM_NOT_DRAFT');
  }

  const safeUpdate: Record<string, any> = {};
  const allowed: string[] = ['diagnosisCodes', 'notes', 'serviceFrom', 'serviceTo'];
  for (const key of allowed) {
    if ((update as any)[key] !== undefined) {
      safeUpdate[key] = (update as any)[key];
    }
  }

  if (update.lines) {
    const lines = buildClaimLines(update.lines);
    safeUpdate.lines = lines;
    safeUpdate.totals = computeClaimTotals(lines as ClaimLineInput[]);
  }

  const updated = await InsuranceClaim.findByIdAndUpdate(id, safeUpdate, { new: true, runValidators: true });
  if (!updated) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');

  logInsuranceAudit(audit, {
    action: 'insurance.claim.updated',
    resource: 'InsuranceClaim',
    resourceId: String(id),
    metadata: { claimNumber: updated.claimNumber },
  });

  return updated;
}

export async function markClaimReady(id: string, audit: AuditContext): Promise<IInsuranceClaimDocument> {
  const claim = await InsuranceClaim.findById(id);
  if (!claim) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');
  if (claim.status !== 'draft') {
    throw new AppError(400, 'يمكن تغيير الحالة إلى جاهزة فقط من حالة مسودة', 'CLAIM_NOT_DRAFT');
  }
  if (!claim.lines.length) {
    throw new AppError(400, 'المطالبة يجب أن تحتوي على سطر واحد على الأقل', 'NO_LINES');
  }
  if (!claim.patient || !claim.policy) {
    throw new AppError(400, 'المطالبة يجب أن ترتبط بمريض وبوليصة', 'MISSING_REFERENCES');
  }

  const updated = await InsuranceClaim.findByIdAndUpdate(id, { status: 'ready' }, { new: true, runValidators: true });
  if (!updated) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');

  logInsuranceAudit(audit, {
    action: 'insurance.claim.ready',
    resource: 'InsuranceClaim',
    resourceId: String(id),
    metadata: { claimNumber: updated.claimNumber },
  });

  return updated;
}

export async function submitClaim(id: string, audit: AuditContext): Promise<IInsuranceClaimDocument> {
  const claim = await InsuranceClaim.findById(id);
  if (!claim) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');
  if (claim.status !== 'ready') {
    throw new AppError(400, 'يمكن تقديم المطالبة فقط من حالة جاهزة', 'CLAIM_NOT_READY');
  }

  const updated = await InsuranceClaim.findByIdAndUpdate(
    id,
    {
      status: 'submitted',
      submittedAt: new Date(),
      submittedBy: new mongoose.Types.ObjectId(audit.userId),
    },
    { new: true, runValidators: true }
  );
  if (!updated) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');

  logInsuranceAudit(audit, {
    action: 'insurance.claim.submitted',
    resource: 'InsuranceClaim',
    resourceId: String(id),
    metadata: { claimNumber: updated.claimNumber },
  });

  return updated;
}

export async function decideClaim(
  id: string,
  decision: {
    decision: 'approved' | 'partially_approved' | 'rejected';
    lines: Array<{
      approvedAmount: number;
      rejectedAmount: number;
      lineStatus: 'approved' | 'partially_approved' | 'rejected';
      rejectionReason?: string;
    }>;
    approvalReference?: string;
    notes?: string;
  },
  audit: AuditContext
): Promise<IInsuranceClaimDocument> {
  const claim = await InsuranceClaim.findById(id);
  if (!claim) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');
  if (claim.status !== 'submitted') {
    throw new AppError(400, 'يمكن البت في المطالبة فقط من حالة مقدمة', 'CLAIM_NOT_SUBMITTED');
  }

  const validDecisions = ['approved', 'partially_approved', 'rejected'];
  if (!validDecisions.includes(decision.decision)) {
    throw new AppError(400, 'قرار غير صالح', 'INVALID_DECISION');
  }

  if (decision.lines.length !== claim.lines.length) {
    throw new AppError(400, 'عدد قرارات الأسطر يجب أن يطابق عدد أسطر المطالبة', 'LINES_COUNT_MISMATCH');
  }

  // Merge decision into claim lines
  const resolvedLines: ClaimLineInput[] = claim.lines.map((cl, i) => {
    const dec = decision.lines[i];
    return {
      requestedAmount: cl.requestedAmount,
      approvedAmount: round2(dec.approvedAmount),
      rejectedAmount: round2(dec.rejectedAmount),
      patientAmount: round2(cl.requestedAmount - dec.approvedAmount),
    };
  });

  const mathCheck = validateDecisionMath(resolvedLines);
  if (!mathCheck.valid) {
    throw new AppError(400, mathCheck.error || 'الحسابات غير صحيحة', 'DECISION_MATH_ERROR');
  }

  const updatedLines = claim.lines.map((cl, i) => {
    const dec = decision.lines[i];
    return {
      ...cl as any,
      approvedAmount: round2(dec.approvedAmount),
      rejectedAmount: round2(dec.rejectedAmount),
      patientAmount: round2(cl.requestedAmount - dec.approvedAmount),
      lineStatus: dec.lineStatus,
      rejectionReason: dec.rejectionReason,
    };
  });

  const totals = computeClaimTotals(resolvedLines);

  const updateData: Record<string, any> = {
    lines: updatedLines,
    totals,
    status: decision.decision,
    decidedAt: new Date(),
    decidedBy: new mongoose.Types.ObjectId(audit.userId),
    approvalReference: decision.approvalReference,
  };

  if (decision.decision === 'rejected' && decision.notes) {
    updateData.rejectionReason = decision.notes;
  }

  const updated = await InsuranceClaim.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
  if (!updated) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');

  logInsuranceAudit(audit, {
    action: 'insurance.claim.decided',
    resource: 'InsuranceClaim',
    resourceId: String(id),
    metadata: {
      claimNumber: updated.claimNumber,
      decision: decision.decision,
      totalApproved: totals.totalApproved,
      totalRejected: totals.totalRejected,
    },
  });

  return updated;
}

export async function cancelClaim(id: string, reason: string, audit: AuditContext): Promise<IInsuranceClaimDocument> {
  const claim = await InsuranceClaim.findById(id);
  if (!claim) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');
  if (claim.status !== 'draft' && claim.status !== 'ready') {
    throw new AppError(400, 'يمكن إلغاء المطالبة من حالة مسودة أو جاهزة فقط', 'CLAIM_CANCEL_NOT_ALLOWED');
  }

  const updated = await InsuranceClaim.findByIdAndUpdate(
    id,
    { status: 'cancelled', notes: reason ? `${claim.notes ? claim.notes + '\n' : ''}إلغاء: ${reason}` : claim.notes },
    { new: true, runValidators: true }
  );
  if (!updated) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');

  logInsuranceAudit(audit, {
    action: 'insurance.claim.cancelled',
    resource: 'InsuranceClaim',
    resourceId: String(id),
    metadata: { claimNumber: updated.claimNumber, reason },
  });

  return updated;
}

export async function getClaim(id: string): Promise<IInsuranceClaimDocument> {
  const claim = await InsuranceClaim.findById(id)
    /* Patient carries no name of its own: the name lives on the linked user
       record, so populate through it instead of selecting fields that do not
       exist on Patient (which returned a bare _id and left every insurance
       screen's patient column blank). */
      .populate({ path: 'patient', select: 'user mrn', populate: { path: 'user', select: 'name phone' } })
    .populate({
      path: 'policy',
      populate: [{ path: 'insurer', select: 'name code' }, { path: 'plan', select: 'name code planType' }],
    })
    .populate('eligibility')
    .populate('appointment')
    .populate('visit')
    .populate('invoice');
  if (!claim) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');
  return claim;
}

export async function listClaims(filters: {
  patient?: string;
  policy?: string;
  insurer?: string;
  status?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}) {
  const { page, limit, skip } = parsePagination({ page: filters.page, limit: filters.limit });

  const query: Record<string, any> = {};
  if (filters.patient) query.patient = filters.patient;
  if (filters.policy) query.policy = filters.policy;
  if (filters.status) query.status = filters.status;

  if (filters.from || filters.to) {
    query.createdAt = {};
    if (filters.from) query.createdAt.$gte = new Date(filters.from);
    if (filters.to) query.createdAt.$lte = new Date(filters.to);
  }

  // Insurer filter: join via policy
  if (filters.insurer) {
    const policyIds = await InsurancePolicy.find({ insurer: filters.insurer }).select('_id').lean();
    query.policy = { $in: policyIds.map((p) => p._id) };
  }

  const [data, total] = await Promise.all([
    InsuranceClaim.find(query)
      /* Patient carries no name of its own: the name lives on the linked user
       record, so populate through it instead of selecting fields that do not
       exist on Patient (which returned a bare _id and left every insurance
       screen's patient column blank). */
      .populate({ path: 'patient', select: 'user mrn', populate: { path: 'user', select: 'name phone' } })
      .populate({ path: 'policy', populate: [{ path: 'insurer', select: 'name code' }] })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    InsuranceClaim.countDocuments(query),
  ]);

  return { data, pagination: paginationMeta({ page, limit, skip }, total) };
}

export async function getClaimSummary(filters: {
  from?: string;
  to?: string;
  insurer?: string;
}) {
  const match: Record<string, any> = {};

  if (filters.from || filters.to) {
    match.createdAt = {};
    if (filters.from) match.createdAt.$gte = new Date(filters.from);
    if (filters.to) match.createdAt.$lte = new Date(filters.to);
  }

  if (filters.insurer) {
    const policyIds = await InsurancePolicy.find({ insurer: filters.insurer }).select('_id').lean();
    match.policy = { $in: policyIds.map((p) => p._id) };
  }

  const agg = await InsuranceClaim.aggregate([
    { $match: { ...match, status: { $nin: ['draft', 'cancelled'] } } },
    {
      $group: {
        _id: null,
        totalClaims: { $sum: 1 },
        totalBilled: { $sum: '$totals.totalBilled' },
        totalApproved: { $sum: '$totals.totalApproved' },
        totalRejected: { $sum: '$totals.totalRejected' },
        patientResponsibility: { $sum: '$totals.patientResponsibility' },
        insurerResponsibility: { $sum: '$totals.insurerResponsibility' },
      },
    },
  ]);

  const result = agg[0] || {
    totalClaims: 0,
    totalBilled: 0,
    totalApproved: 0,
    totalRejected: 0,
    patientResponsibility: 0,
    insurerResponsibility: 0,
  };

  return {
    totalClaims: result.totalClaims,
    totalBilled: round2(result.totalBilled),
    totalApproved: round2(result.totalApproved),
    totalRejected: round2(result.totalRejected),
    patientResponsibility: round2(result.patientResponsibility),
    insurerResponsibility: round2(result.insurerResponsibility),
    approvalRate: result.totalBilled > 0 ? round2((result.totalApproved / result.totalBilled) * 100) : 0,
  };
}

export async function getClaimsByInsurer(insurerId: string, filters: { from?: string; to?: string; page?: number; limit?: number }) {
  const match: any = {};
  const policies = await InsurancePolicy.find({ insurer: insurerId }).select('_id').lean();
  match.policy = { $in: policies.map((p: any) => p._id) };
  if (filters.from || filters.to) {
    match.createdAt = {};
    if (filters.from) match.createdAt.$gte = new Date(filters.from);
    if (filters.to) match.createdAt.$lte = new Date(filters.to);
  }
  const { page = 1, limit = 20 } = filters || {};
  const skip = (page - 1) * limit;
  const [data, total] = await Promise.all([
    InsuranceClaim.find(match).populate('patient', 'name').populate({ path: 'policy', populate: { path: 'insurer', select: 'name' } }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    InsuranceClaim.countDocuments(match),
  ]);
  await attachPatientNames(data as Array<{ patient?: unknown }>);
  return { data, pagination: paginationMeta({ page, limit, skip }, total) };
}

export async function getMyPolicies(userId: string) {
  const patient = await Patient.findOne({ user: userId }).select('_id').lean();
  if (!patient) return [];
  return InsurancePolicy.find({ patient: patient._id, status: 'active' })
    .populate('insurer', 'name code')
    .populate('plan', 'name planType coveragePercent')
    .sort({ priority: 1 })
    .lean() as unknown as any[];
}

export async function getMyClaims(userId: string, filters: { page?: number; limit?: number }) {
  const { page = 1, limit = 20 } = filters || {};
  const skip = (page - 1) * limit;
  const patient = await Patient.findOne({ user: userId }).select('_id').lean();
  if (!patient) return { data: [], pagination: paginationMeta({ page, limit, skip }, 0) };
  const match = { patient: patient._id };
  const [data, total] = await Promise.all([
    InsuranceClaim.find(match)
      .populate({ path: 'policy', populate: { path: 'insurer', select: 'name' } })
      .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    InsuranceClaim.countDocuments(match),
  ]);
  return { data, pagination: paginationMeta({ page, limit, skip }, total) };
}

export async function getMyClaimDetail(userId: string, claimId: string) {
  const patient = await Patient.findOne({ user: userId }).select('_id').lean();
  if (!patient) throw new AppError(403, 'غير مصرح بالوصول لهذه المطالبة', 'FORBIDDEN');
  const claim = await InsuranceClaim.findById(claimId)
    .populate({ path: 'policy', populate: [{ path: 'insurer', select: 'name code' }, { path: 'plan', select: 'name' }] })
    .populate('patient', 'name')
    .lean();
  if (!claim) throw new AppError(404, 'المطالبة غير موجودة', 'CLAIM_NOT_FOUND');
  if (String(claim.patient?._id || claim.patient) !== String(patient._id)) {
    throw new AppError(403, 'غير مصرح بالوصول لهذه المطالبة', 'FORBIDDEN');
  }
  return claim;
}
