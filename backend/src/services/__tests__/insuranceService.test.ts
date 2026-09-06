import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Patient from '../../models/Patient';
import InsuranceCompany from '../../models/InsuranceCompany';
import InsurancePlan from '../../models/InsurancePlan';
import InsurancePolicy from '../../models/InsurancePolicy';
import Eligibility from '../../models/Eligibility';
import InsuranceClaim from '../../models/InsuranceClaim';

import {
  computeInsuranceSplit,
  computeClaimTotals,
  validateDecisionMath,
  isPolicyActive,
  type ClaimLineInput,
} from '../insuranceMath';

import {
  createCompany,
  listCompanies,
  createPlan,
  createPolicy,
  checkEligibility,
  createClaim,
  submitClaim,
  markClaimReady,
  decideClaim,
  cancelClaim,
} from '../insuranceService';

const TEST_URI = 'mongodb://localhost:27017/dz-insurance-test';

let userId = '';
let patientId = '';
let companyId = '';
let planId = '';
let policyId = '';
const audit = { userId: '', req: {} as any };

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.syncIndexes(),
    Patient.syncIndexes(),
    InsuranceCompany.syncIndexes(),
    InsurancePlan.syncIndexes(),
    InsurancePolicy.syncIndexes(),
    Eligibility.syncIndexes(),
    InsuranceClaim.syncIndexes(),
  ]);

  const user = await User.create({
    name: 'مستخدم اختبار',
    email: 'ins-test@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'receptionist',
  });
  userId = String(user._id);
  audit.userId = userId;

  const patientUser = await User.create({
    name: 'مريض اختبار',
    email: 'ins-patient@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'patient',
  });

  const patient = await Patient.create({
    user: patientUser._id,
    source: 'reception',
  });
  patientId = String(patient._id);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

/* ════════════════════════════════════════════════════════
   insuranceMath — pure, no DB
   ════════════════════════════════════════════════════════ */

describe('computeInsuranceSplit', () => {
  it('basic coverage — 80% of 1000 = 800 insurer, 200 patient', () => {
    const result = computeInsuranceSplit({ grossAmount: 1000, coveragePercent: 80 });
    expect(result.insurerAmount).toBe(800);
    expect(result.patientAmount).toBe(200);
    expect(result.deductibleApplied).toBe(0);
    expect(result.copayApplied).toBe(0);
  });

  it('with copay — adds copay to patient share', () => {
    const result = computeInsuranceSplit({ grossAmount: 1000, coveragePercent: 80, copay: 50 });
    expect(result.insurerAmount).toBe(800);
    expect(result.patientAmount).toBe(250);
    expect(result.copayApplied).toBe(50);
  });

  it('with deductible — reduces insurer share', () => {
    const result = computeInsuranceSplit({ grossAmount: 1000, coveragePercent: 80, deductibleRemaining: 100 });
    expect(result.deductibleApplied).toBe(100);
    expect(result.insurerAmount).toBe(700);
    expect(result.patientAmount).toBe(300);
  });

  it('with max cap — caps insurer amount', () => {
    const result = computeInsuranceSplit({ grossAmount: 1000, coveragePercent: 80, maxCap: 500 });
    expect(result.insurerAmount).toBe(500);
    expect(result.patientAmount).toBe(500);
  });

  it('0% coverage — 100% patient responsibility', () => {
    const result = computeInsuranceSplit({ grossAmount: 1000, coveragePercent: 0 });
    expect(result.insurerAmount).toBe(0);
    expect(result.patientAmount).toBe(1000);
  });

  it('100% coverage — insurer pays all plus copay added to patient', () => {
    const result = computeInsuranceSplit({ grossAmount: 1000, coveragePercent: 100, copay: 20 });
    expect(result.insurerAmount).toBe(1000);
    expect(result.patientAmount).toBe(20);
    expect(result.copayApplied).toBe(20);
  });
});

describe('computeClaimTotals', () => {
  it('multiple lines — sums correctly', () => {
    const lines: ClaimLineInput[] = [
      { requestedAmount: 500, approvedAmount: 400, rejectedAmount: 100 },
      { requestedAmount: 300, approvedAmount: 300, rejectedAmount: 0 },
    ];
    const totals = computeClaimTotals(lines);
    expect(totals.totalBilled).toBe(800);
    expect(totals.totalApproved).toBe(700);
    expect(totals.totalRejected).toBe(100);
    expect(totals.insurerResponsibility).toBe(700);
    expect(totals.patientResponsibility).toBe(100);
  });

  it('empty lines — returns zeros', () => {
    const totals = computeClaimTotals([]);
    expect(totals.totalBilled).toBe(0);
    expect(totals.totalApproved).toBe(0);
    expect(totals.totalRejected).toBe(0);
    expect(totals.patientResponsibility).toBe(0);
    expect(totals.insurerResponsibility).toBe(0);
  });
});

describe('validateDecisionMath', () => {
  it('valid partial approval', () => {
    const lines: ClaimLineInput[] = [
      { requestedAmount: 1000, approvedAmount: 700, rejectedAmount: 300 },
    ];
    const result = validateDecisionMath(lines);
    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('invalid — approved + rejected exceeds requested', () => {
    const lines: ClaimLineInput[] = [
      { requestedAmount: 500, approvedAmount: 400, rejectedAmount: 200 },
    ];
    const result = validateDecisionMath(lines);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('exceeds requested');
  });
});

describe('isPolicyActive', () => {
  it('active within date range', () => {
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);

    expect(isPolicyActive({ status: 'active', effectiveFrom: past, effectiveTo: future })).toBe(true);
  });

  it('expired — effectiveTo in the past', () => {
    const past1 = new Date();
    past1.setFullYear(past1.getFullYear() - 2);
    const past2 = new Date();
    past2.setFullYear(past2.getFullYear() - 1);

    expect(isPolicyActive({ status: 'active', effectiveFrom: past1, effectiveTo: past2 })).toBe(false);
  });

  it('wrong status — suspended is not active', () => {
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);

    expect(isPolicyActive({ status: 'suspended', effectiveFrom: past, effectiveTo: future })).toBe(false);
  });
});

/* ════════════════════════════════════════════════════════
   insuranceService — with DB
   ════════════════════════════════════════════════════════ */

describe('createCompany', () => {
  it('creates company successfully', async () => {
    const company = await createCompany(
      { name: 'شركة بريمة', licenseNumber: 'LIC-001', contactName: 'أحمد', phone: '0500000000' },
      audit
    );
    companyId = String(company._id);
    expect(company.name).toBe('شركة بريمة');
    expect(company.code).toMatch(/^INS-/);
    expect(company.isActive).toBe(true);
  });

  it('rejects duplicate company name', async () => {
    await expect(
      createCompany({ name: 'شركة بريمة' }, audit)
    ).rejects.toMatchObject({ code: 'DUPLICATE_COMPANY_NAME' });
  });
});

describe('listCompanies', () => {
  it('returns companies with search filter', async () => {
    await createCompany({ name: 'شركة اختبار البحث' }, audit);

    const result = await listCompanies({ search: 'البحث' });
    expect(result.data.length).toBeGreaterThanOrEqual(1);
    expect(result.data.some((c) => c.name.includes('البحث'))).toBe(true);
  });
});

describe('createPlan', () => {
  it('creates plan linked to company', async () => {
    const plan = await createPlan(
      { insurer: companyId, name: 'الخطة الأساسية', code: 'BASIC-01', planType: 'basic', coveragePercent: 80, copay: 20 },
      audit
    );
    planId = String(plan._id);
    expect(plan.name).toBe('الخطة الأساسية');
    expect(plan.coveragePercent).toBe(80);
    expect(String(plan.insurer)).toBe(companyId);
  });
});

describe('createPolicy', () => {
  it('creates policy successfully', async () => {
    const from = new Date();
    from.setFullYear(from.getFullYear() - 1);
    const to = new Date();
    to.setFullYear(to.getFullYear() + 1);

    const policy = await createPolicy(
      {
        patient: patientId,
        insurer: companyId,
        plan: planId,
        memberNumber: 'MEM-001',
        holderName: 'حامل البوليصة',
        effectiveFrom: from,
        effectiveTo: to,
      },
      audit
    );
    policyId = String(policy._id);
    expect(policy.memberNumber).toBe('MEM-001');
    expect(policy.status).toBe('active');
    expect(String(policy.patient)).toBe(patientId);
  });

  it('rejects invalid dates — from >= to', async () => {
    const from = new Date('2026-12-31');
    const to = new Date('2026-01-01');

    await expect(
      createPolicy(
        {
          patient: patientId,
          insurer: companyId,
          plan: planId,
          memberNumber: 'MEM-BAD',
          holderName: 'بوليصة',
          effectiveFrom: from,
          effectiveTo: to,
        },
        audit
      )
    ).rejects.toMatchObject({ code: 'DATE_RANGE_INVALID' });
  });
});

describe('checkEligibility', () => {
  it('returns eligible for active policy', async () => {
    const elig = await checkEligibility(
      { patientId, policyId, checkedBy: userId },
      audit
    );
    expect(elig.status).toBe('eligible');
    expect(String(elig.patient)).toBe(patientId);
    expect(String(elig.policy)).toBe(policyId);
  });

  it('auto-sets policy to expired when effectiveTo is in the past', async () => {
    const pastFrom = new Date();
    pastFrom.setFullYear(pastFrom.getFullYear() - 3);
    const pastTo = new Date();
    pastTo.setFullYear(pastTo.getFullYear() - 1);

    const expiredPolicy = await InsurancePolicy.create({
      patient: patientId,
      insurer: companyId,
      plan: planId,
      memberNumber: 'MEM-EXP',
      holderName: 'بوليصة منتهية',
      effectiveFrom: pastFrom,
      effectiveTo: pastTo,
      status: 'active',
      relationship: 'self',
      priority: 1,
    });

    const elig = await checkEligibility(
      { patientId, policyId: String(expiredPolicy._id), checkedBy: userId },
      audit
    );
    expect(elig.status).toBe('expired');

    const refreshed = await InsurancePolicy.findById(expiredPolicy._id);
    expect(refreshed!.status).toBe('expired');
  });
});

describe('createClaim', () => {
  let claimId = '';

  it('creates claim with lines', async () => {
    const claim = await createClaim(
      {
        patientId,
        policyId,
        lines: [
          { lineType: 'service', descriptionSnapshot: 'استشارة', quantity: 1, unitPrice: 200 },
          { lineType: 'medication', descriptionSnapshot: 'دواء', quantity: 2, unitPrice: 50 },
        ],
        diagnosisCodes: ['J06.9'],
      },
      audit
    );
    claimId = String(claim._id);
    expect(claim.claimNumber).toBeDefined();
    expect(claim.status).toBe('draft');
    expect(claim.lines).toHaveLength(2);
    expect(claim.totals.totalBilled).toBe(300);
  });

  it('rejects duplicate appointment claim', async () => {
    const appointmentId = new mongoose.Types.ObjectId();

    const first = await createClaim(
      { patientId, policyId, appointmentId: String(appointmentId), lines: [{ lineType: 'service', descriptionSnapshot: 'test', quantity: 1, unitPrice: 100 }] },
      audit
    );

    const second = await createClaim(
      { patientId, policyId, appointmentId: String(appointmentId), lines: [{ lineType: 'service', descriptionSnapshot: 'test 2', quantity: 1, unitPrice: 150 }] },
      audit
    );

    expect(String(second._id)).toBe(String(first._id));
  });

  it('submitClaim — draft → ready → submitted lifecycle', async () => {
    const ready = await markClaimReady(claimId, audit);
    expect(ready.status).toBe('ready');

    const submitted = await submitClaim(claimId, audit);
    expect(submitted.status).toBe('submitted');
    expect(submitted.submittedAt).toBeDefined();
  });

  it('decideClaim — approved', async () => {
    const decision = await decideClaim(
      claimId,
      {
        decision: 'approved',
        lines: [
          { approvedAmount: 200, rejectedAmount: 0, lineStatus: 'approved' },
          { approvedAmount: 100, rejectedAmount: 0, lineStatus: 'approved' },
        ],
        approvalReference: 'REF-001',
      },
      audit
    );
    expect(decision.status).toBe('approved');
    expect(decision.totals.totalApproved).toBe(300);
    expect(decision.totals.totalRejected).toBe(0);
  });

  it('decideClaim — partially approved (on a new claim)', async () => {
    const claim = await createClaim(
      {
        patientId,
        policyId,
        lines: [{ lineType: 'service', descriptionSnapshot: 'فحص', quantity: 1, unitPrice: 400 }],
      },
      audit
    );
    await markClaimReady(String(claim._id), audit);
    await submitClaim(String(claim._id), audit);

    const decided = await decideClaim(
      String(claim._id),
      {
        decision: 'partially_approved',
        lines: [{ approvedAmount: 250, rejectedAmount: 150, lineStatus: 'partially_approved', rejectionReason: 'يتجاوز الحد' }],
      },
      audit
    );
    expect(decided.status).toBe('partially_approved');
    expect(decided.totals.totalApproved).toBe(250);
    expect(decided.totals.totalRejected).toBe(150);
  });

  it('decideClaim — rejected', async () => {
    const claim = await createClaim(
      {
        patientId,
        policyId,
        lines: [{ lineType: 'medication', descriptionSnapshot: 'دواء مرفوض', quantity: 1, unitPrice: 100 }],
      },
      audit
    );
    await markClaimReady(String(claim._id), audit);
    await submitClaim(String(claim._id), audit);

    const decided = await decideClaim(
      String(claim._id),
      {
        decision: 'rejected',
        lines: [{ approvedAmount: 0, rejectedAmount: 100, lineStatus: 'rejected', rejectionReason: 'غير مغطي' }],
        notes: 'مرفوض من الشركة',
      },
      audit
    );
    expect(decided.status).toBe('rejected');
    expect(decided.totals.totalApproved).toBe(0);
    expect(decided.totals.totalRejected).toBe(100);
    expect(decided.rejectionReason).toBe('مرفوض من الشركة');
  });

  it('cancelClaim — draft claim cancelled successfully', async () => {
    const claim = await createClaim(
      {
        patientId,
        policyId,
        lines: [{ lineType: 'service', descriptionSnapshot: 'إلغاء', quantity: 1, unitPrice: 100 }],
      },
      audit
    );

    const cancelled = await cancelClaim(String(claim._id), 'تم الإلغاء بناءً على طلب المريض', audit);
    expect(cancelled.status).toBe('cancelled');
  });

  it('cancelClaim — submitted claim cannot be cancelled', async () => {
    const claim = await createClaim(
      {
        patientId,
        policyId,
        lines: [{ lineType: 'service', descriptionSnapshot: 'لا يُلغي', quantity: 1, unitPrice: 100 }],
      },
      audit
    );
    await markClaimReady(String(claim._id), audit);
    await submitClaim(String(claim._id), audit);

    await expect(
      cancelClaim(String(claim._id), 'سبب', audit)
    ).rejects.toMatchObject({ code: 'CLAIM_CANCEL_NOT_ALLOWED' });
  });
});
