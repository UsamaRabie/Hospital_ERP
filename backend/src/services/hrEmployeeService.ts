import mongoose from 'mongoose';
import Employee, { EmploymentStatus, IEmployeeDocument } from '../models/Employee';
import JobPosition from '../models/JobPosition';
import Contract, { ContractStatus, ContractType, IContractDocument } from '../models/Contract';
import User from '../models/User';
import Department from '../models/Department';
import Branch from '../models/Branch';
import {
  nextEmployeeNumber,
  nextContractNumber,
  nextContractAmendmentNumber,
} from './counterService';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { escapeRegexSafe } from '../utils/helpers';
import {
  ActorContext,
  sanitizeContractForActor,
  sanitizeEmployeeForActor,
  hasPermission,
} from './hrDto';
import type { AuthRequest } from '../types';
import { contractRangesOverlap } from '../utils/payrollMath';

const EMPLOYMENT_STATUSES: EmploymentStatus[] = ['active', 'inactive', 'suspended', 'terminated', 'on_leave'];

/* ============================================================
 * JOB POSITIONS
 * ============================================================ */

export async function listPositions(query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (typeof query.active === 'boolean') filter.active = query.active;
  if (query.q && String(query.q).trim()) {
    const term = escapeRegexSafe(String(query.q).trim());
    filter.$or = [{ name: { $regex: term, $options: 'i' } }, { code: { $regex: `^${term.toUpperCase()}` } }];
  }
  const [items, total] = await Promise.all([
    JobPosition.find(filter).sort({ active: -1, name: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    JobPosition.countDocuments(filter),
  ]);
  return { items, pagination: paginationMeta(pagination, total) };
}

export async function createPosition(actor: ActorContext, payload: Record<string, unknown>) {
  if (!payload.code || !payload.name) throw new AppError(400, 'الرمز والاسم مطلوبان', 'POSITION_INVALID');
  const code = String(payload.code).trim().toUpperCase();
  if (await JobPosition.findOne({ code })) throw new AppError(409, 'رمز الوظيفة مستخدم مسبقاً', 'POSITION_CODE_CONFLICT');
  const position = await JobPosition.create({
    code,
    name: String(payload.name).trim(),
    description: payload.description ? String(payload.description) : undefined,
    department: payload.department || undefined,
    branch: payload.branch || undefined,
    active: payload.active === false ? false : true,
  });
  await logAudit({ user: actor as never } as never, {
    action: 'hr.position_created',
    resource: 'JobPosition',
    resourceId: String(position._id),
    metadata: { code },
  });
  return position.toObject();
}

export async function updatePosition(actor: ActorContext, id: string, payload: Record<string, unknown>) {
  const updates: Record<string, unknown> = {};
  for (const key of ['name', 'description', 'department', 'branch']) {
    if (payload[key] !== undefined) updates[key] = payload[key];
  }
  const position = await JobPosition.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
  if (!position) throw new AppError(404, 'الوظيفة غير موجودة', 'POSITION_NOT_FOUND');
  await logAudit({ user: actor as never } as never, {
    action: 'hr.position_updated',
    resource: 'JobPosition',
    resourceId: String(position._id),
    metadata: { keys: Object.keys(updates) },
  });
  return position.toObject();
}

export async function setPositionStatus(actor: ActorContext, id: string, active: boolean) {
  /* Soft deactivation only — referenced positions are history, never deleted */
  const position = await JobPosition.findByIdAndUpdate(id, { active }, { new: true });
  if (!position) throw new AppError(404, 'الوظيفة غير موجودة', 'POSITION_NOT_FOUND');
  await logAudit({ user: actor as never } as never, {
    action: active ? 'hr.position_activated' : 'hr.position_deactivated',
    resource: 'JobPosition',
    resourceId: String(position._id),
    metadata: {},
  });
  return position.toObject();
}

/** Resolves a job position from an id OR its unique code. */
export async function resolvePosition(idOrCode: string) {
  if (mongoose.isValidObjectId(idOrCode)) {
    const byId = await JobPosition.findById(idOrCode);
    if (byId) return byId;
  }
  const byCode = await JobPosition.findOne({ code: String(idOrCode).trim().toUpperCase() });
  if (!byCode) throw new AppError(400, 'الوظيفة المحددة غير موجودة أو غير نشطة', 'POSITION_NOT_FOUND');
  if (!byCode.active) throw new AppError(400, 'لا يمكن تعيين موظف على وظيفة غير نشطة', 'POSITION_NOT_ACTIVE');
  return byCode;
}

/* ============================================================
 * EMPLOYEES
 * ============================================================ */

export interface EmployeeListFilters {
  status?: string;
  department?: string;
  branch?: string;
  jobPosition?: string;
  q?: string;
  /** alias accepted from HTTP layer (`?search=`) */
  search?: string;
}

export async function listEmployees(actor: ActorContext, filters: EmployeeListFilters, query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.status && EMPLOYMENT_STATUSES.includes(filters.status as EmploymentStatus)) filter.employmentStatus = filters.status;
  if (filters.department && mongoose.isValidObjectId(filters.department)) filter.department = filters.department;
  if (filters.branch && mongoose.isValidObjectId(filters.branch)) filter.branch = filters.branch;
  if (filters.jobPosition && mongoose.isValidObjectId(filters.jobPosition)) filter.jobPosition = filters.jobPosition;
  const term = filters.search ?? filters.q;
  if (term && String(term).trim()) {
    /* Anchored prefix on the unique employee number + indexed name prefix —
       both index-usable; case-sensitive uppercase codes stay index-friendly */
    const safeTerm = escapeRegexSafe(String(term).trim());
    filter.$or = [
      { employeeCode: { $regex: `^${safeTerm.toUpperCase()}` } },
      { name: { $regex: safeTerm, $options: 'i' } },
    ];
  }

  const [docs, total] = await Promise.all([
    Employee.find(filter)
      .populate('user', 'name email avatar')
      .populate('jobPosition', 'code name')
      .populate('department', 'name')
      .populate('branch', 'name')
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Employee.countDocuments(filter),
  ]);

  return {
    employees: docs.map((d) => sanitizeEmployeeForActor(d, actor)),
    canSeeSalary: hasPermission(actor, 'salaries.view'),
    pagination: paginationMeta(pagination, total),
  };
}

export interface CreateEmployeePayload {
  name: string;
  nameEn?: string;
  email?: string;
  phone?: string;
  jobPosition?: string; // id or code
  department?: string;
  branch?: string;
  joiningDate?: Date | string;
  contractType?: 'full_time' | 'part_time' | 'contract';
  nationalId?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  manager?: string;
  notes?: string;
  createAccount?: boolean;
  accountRole?: string;
  accountPassword?: string;
}

export async function createEmployee(req: AuthRequest, actor: ActorContext, payload: CreateEmployeePayload) {
  if (!payload.name || String(payload.name).trim().length < 2) {
    throw new AppError(400, 'اسم الموظف مطلوب', 'EMPLOYEE_INVALID');
  }

  let jobPositionId: mongoose.Types.ObjectId | undefined;
  if (payload.jobPosition) {
    jobPositionId = (await resolvePosition(String(payload.jobPosition)))._id as mongoose.Types.ObjectId;
  }

  if (payload.department && !(await Department.findById(payload.department))) {
    throw new AppError(400, 'القسم المحدد غير موجود', 'INVALID_REFERENCE');
  }
  if (payload.branch && !(await Branch.findById(payload.branch))) {
    throw new AppError(400, 'الفرع المحدد غير موجود', 'INVALID_REFERENCE');
  }
  if (payload.manager && !mongoose.isValidObjectId(String(payload.manager))) {
    throw new AppError(400, 'المدير المحدد غير صحيح', 'INVALID_REFERENCE');
  }

  /* Optional login account — identity stays owned by the User model */
  let userId: mongoose.Types.ObjectId | undefined;
  if (payload.createAccount) {
    const accountRole = payload.accountRole || 'receptionist';
    if (!['receptionist', 'nurse', 'accountant'].includes(accountRole)) {
      throw new AppError(400, 'دور الحساب غير صحيح', 'EMPLOYEE_INVALID');
    }
    if (!payload.email || !payload.accountPassword || String(payload.accountPassword).length < 6) {
      throw new AppError(400, 'البريد وكلمة مرور صحيحة مطلوبة لإنشاء حساب دخول', 'EMPLOYEE_INVALID');
    }
    if (await User.findOne({ email: payload.email })) {
      throw new AppError(409, 'البريد الإلكتروني مسجل مسبقاً', 'EMPLOYEE_EMAIL_CONFLICT');
    }
    const accountUser = await User.create({
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      password: payload.accountPassword,
      role: accountRole,
      isVerified: true,
      isActive: true,
    });
    userId = accountUser._id as mongoose.Types.ObjectId;
  }

  /* Atomic, monotonic, never-reused employee number (spec §2) */
  const employeeCode = await nextEmployeeNumber();

  let employee: IEmployeeDocument;
  try {
    employee = await Employee.create({
      user: userId,
      employeeCode,
      name: String(payload.name).trim(),
      nameEn: payload.nameEn,
      email: payload.email,
      phone: payload.phone,
      jobPosition: jobPositionId,
      department: payload.department || undefined,
      branch: payload.branch || undefined,
      joiningDate: payload.joiningDate ? new Date(payload.joiningDate as string) : undefined,
      employmentStatus: 'active',
      contractType: payload.contractType,
      nationalId: payload.nationalId,
      emergencyContactName: payload.emergencyContactName,
      emergencyContactPhone: payload.emergencyContactPhone,
      manager: payload.manager,
      notes: payload.notes,
      createdBy: actor.id,
    });
  } catch (err) {
    /* Roll back a just-created login account if the employee insert failed */
    if (userId) await User.deleteOne({ _id: userId }).catch(() => {});
    throw err;
  }

  await logAudit(req, {
    action: 'hr.employee_created',
    resource: 'Employee',
    resourceId: String(employee._id),
    metadata: { employeeCode, hasAccount: !!userId, positionCode: jobPositionId ? 'set' : null },
  });

  return sanitizeEmployeeForActor(employee.toObject() as unknown as Record<string, unknown>, actor);
}

export async function getEmployeeDetail(actor: ActorContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const doc = await Employee.findById(id)
    .populate('user', 'name email avatar')
    .populate('jobPosition', 'code name')
    .populate('department', 'name')
    .populate('branch', 'name')
    .populate('manager', 'name employeeCode')
    .lean();
  if (!doc) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');
  return sanitizeEmployeeForActor(doc, actor);
}

export interface UpdateEmployeePayload {
  name?: string;
  nameEn?: string;
  email?: string;
  phone?: string;
  jobPosition?: string;
  department?: string;
  branch?: string;
  joiningDate?: string;
  contractType?: 'full_time' | 'part_time' | 'contract';
  nationalId?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  manager?: string | null;
  notes?: string;
}

export async function updateEmployee(req: AuthRequest, actor: ActorContext, id: string, payload: UpdateEmployeePayload) {
  /* Curated whitelist only — never spread request bodies into updates */
  const updates: Record<string, unknown> = {};
  for (const key of [
    'nameEn', 'email', 'phone', 'nationalId',
    'emergencyContactName', 'emergencyContactPhone', 'notes',
  ] as const) {
    if ((payload as Record<string, unknown>)[key] !== undefined) updates[key] = payload[key];
  }
  if (payload.name !== undefined) {
    if (String(payload.name).trim().length < 2) throw new AppError(400, 'اسم الموظف غير صحيح', 'EMPLOYEE_INVALID');
    updates.name = String(payload.name).trim();
  }
  if (payload.jobPosition !== undefined) {
    updates.jobPosition = (await resolvePosition(String(payload.jobPosition)))._id;
  }
  if (payload.department !== undefined) {
    if (!(await Department.findById(payload.department))) throw new AppError(400, 'القسم المحدد غير موجود', 'INVALID_REFERENCE');
    updates.department = payload.department;
  }
  if (payload.branch !== undefined) {
    if (!(await Branch.findById(payload.branch))) throw new AppError(400, 'الفرع المحدد غير موجود', 'INVALID_REFERENCE');
    updates.branch = payload.branch;
  }
  if (payload.manager !== undefined) {
    updates.manager = payload.manager === null ? null : payload.manager;
  }
  if (payload.joiningDate !== undefined) updates.joiningDate = new Date(payload.joiningDate);
  if (payload.contractType !== undefined) updates.contractType = payload.contractType;

  const employee = await Employee.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
  if (!employee) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');

  await logAudit(req, {
    action: 'hr.employee_updated',
    resource: 'Employee',
    resourceId: String(employee._id),
    metadata: { keys: Object.keys(updates) },
  });

  return sanitizeEmployeeForActor(employee.toObject() as unknown as Record<string, unknown>, actor);
}

/* Allowed status transitions — lifecycle integrity, not free-form flags */
const STATUS_TRANSITIONS: Record<EmploymentStatus, EmploymentStatus[]> = {
  active: ['inactive', 'suspended', 'terminated', 'on_leave'],
  inactive: ['active', 'terminated'],
  suspended: ['active', 'terminated'],
  terminated: [],
  on_leave: ['active', 'suspended', 'terminated'],
};

export async function setEmployeeStatus(
  req: AuthRequest,
  actor: ActorContext,
  id: string,
  status: string
): Promise<Record<string, unknown>> {
  if (!EMPLOYMENT_STATUSES.includes(status as EmploymentStatus)) {
    throw new AppError(400, 'حالة التوظيف غير صحيحة', 'EMPLOYEE_STATUS_INVALID');
  }
  const employee = await Employee.findById(id);
  if (!employee) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');

  const current = employee.employmentStatus;
  if (current === status) {
    throw new AppError(409, 'الموظف في هذه الحالة بالفعل', 'EMPLOYEE_STATUS_UNCHANGED');
  }
  if (!STATUS_TRANSITIONS[current].includes(status as EmploymentStatus)) {
    throw new AppError(409, `لا يمكن الانتقال من ${current} إلى ${status}`, 'EMPLOYEE_STATUS_TRANSITION_INVALID');
  }

  employee.employmentStatus = status as EmploymentStatus;
  if (status === 'terminated') employee.terminationDate = new Date();
  await employee.save();

  /* Login accounts follow employment state */
  if (employee.user) {
    const deactivate = ['suspended', 'terminated'].includes(status);
    await User.findByIdAndUpdate(employee.user, { isActive: !deactivate });
  }

  await logAudit(req, {
    action: 'hr.employee_status_changed',
    resource: 'Employee',
    resourceId: String(employee._id),
    metadata: { from: current, to: status },
  });

  return sanitizeEmployeeForActor(employee.toObject() as unknown as Record<string, unknown>, actor);
}

/* ============================================================
 * CONTRACTS
 * ============================================================ */

const CONTRACT_TYPES: ContractType[] = ['permanent', 'temporary', 'probation', 'part_time', 'contract'];

function assertMoney(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new AppError(400, `${label} غير صحيح`, 'CONTRACT_INVALID');
  return Math.round(n * 100) / 100;
}

function normalizeLines(input: unknown): { code: string; label: string; amount: number }[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 20).map((raw) => {
    const line = raw as unknown as Record<string, unknown>;
    return {
      code: String(line.code ?? '').slice(0, 40),
      label: String(line.label ?? '').slice(0, 150),
      amount: assertMoney(line.amount, 'قيمة البند'),
    };
  });
}

export async function listContracts(actor: ActorContext, filters: { employee?: string; status?: string }, query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.employee && mongoose.isValidObjectId(filters.employee)) filter.employee = filters.employee;
  if (filters.status && ['draft', 'active', 'expired', 'terminated', 'cancelled'].includes(filters.status)) filter.status = filters.status;

  const [docs, total] = await Promise.all([
    Contract.find(filter).populate('employee', 'name employeeCode').sort({ startDate: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Contract.countDocuments(filter),
  ]);
  return {
    contracts: docs.map((d) => sanitizeContractForActor(d, actor)),
    canSeeMoney: actor.permissions.includes('hr.payroll.view') || actor.permissions.includes('salaries.view'),
    pagination: paginationMeta(pagination, total),
  };
}

export async function getContractDetail(actor: ActorContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const doc = await Contract.findById(id).populate('employee', 'name employeeCode').lean();
  if (!doc) throw new AppError(404, 'العقد غير موجود', 'CONTRACT_NOT_FOUND');
  return sanitizeContractForActor(doc, actor);
}

export interface CreateContractPayload {
  employee: string;
  contractType: ContractType;
  startDate: Date | string;
  endDate?: Date | string | null;
  baseSalary: number;
  allowances?: unknown[];
  deductions?: unknown[];
  workingHoursPerWeek?: number;
  notes?: string;
}

export async function createContract(req: AuthRequest, actor: ActorContext, payload: CreateContractPayload) {
  if (!mongoose.isValidObjectId(String(payload.employee))) throw new AppError(400, 'معرف الموظف غير صحيح', 'INVALID_ID');
  const employee = await Employee.findById(payload.employee);
  if (!employee) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');

  if (!CONTRACT_TYPES.includes(payload.contractType)) throw new AppError(400, 'نوع العقد غير صحيح', 'CONTRACT_INVALID');

  const startDate = new Date(payload.startDate);
  if (Number.isNaN(startDate.getTime())) throw new AppError(400, 'تاريخ بداية العقد غير صحيح', 'CONTRACT_INVALID');
  const endDate = payload.endDate ? new Date(payload.endDate as string) : undefined;
  if (endDate && Number.isNaN(endDate.getTime())) throw new AppError(400, 'تاريخ نهاية العقد غير صحيح', 'CONTRACT_INVALID');
  if (endDate && endDate.getTime() <= startDate.getTime()) {
    throw new AppError(400, 'يجب أن يكون تاريخ النهاية بعد تاريخ البداية', 'CONTRACT_INVALID');
  }

  const baseSalary = assertMoney(payload.baseSalary, 'الراتب الأساسي');
  const allowances = normalizeLines(payload.allowances);
  const deductions = normalizeLines(payload.deductions);

  /* Overlap guard vs the employee's non-cancelled contracts (service-level —
     Mongo cannot express range overlap natively). Cancelled/expired/terminated
     contracts are historical and may be overlapped by new ones freely? NO:
     expired/terminated keep their historical ranges but re-hiring after them
     is legitimate, so only draft+active block overlaps. */
  const blockingStatuses: ContractStatus[] = ['draft', 'active'];
  const existing = await Contract.find({ employee: employee._id, status: { $in: blockingStatuses } }).lean();
  for (const c of existing) {
    if (contractRangesOverlap(startDate, endDate ?? undefined, c.startDate, c.endDate ?? undefined)) {
      throw new AppError(409, `يتعارض العقد الجديد مع العقد ${c.contractNumber}`, 'CONTRACT_OVERLAP');
    }
  }

  const contractNumber = await nextContractNumber();

  const contract = await Contract.create({
    employee: employee._id,
    contractNumber,
    contractType: payload.contractType,
    startDate,
    endDate,
    status: 'draft',
    baseSalary,
    allowances,
    deductions,
    workingHoursPerWeek: Math.min(Math.max(Number(payload.workingHoursPerWeek) || 40, 1), 60),
    notes: payload.notes,
    createdBy: actor.id,
  });

  await logAudit(req, {
    action: 'hr.contract_created',
    resource: 'Contract',
    resourceId: String(contract._id),
    metadata: { contractNumber, employeeCode: employee.employeeCode, contractType: payload.contractType },
  });

  return sanitizeContractForActor(contract.toObject() as unknown as Record<string, unknown>, actor);
}

/**
 * Activation is the point of no return: the contract becomes immutable and
 * the DB-level partial unique index guarantees at most ONE active contract
 * per employee even under concurrent activation attempts.
 */
export async function activateContract(req: AuthRequest, actor: ActorContext, id: string) {
  /* Pre-check for ANY other active contract — the one-active rule is absolute
     (matches the partial unique index backstop); terminate the old contract first */
  const contract = await Contract.findById(id);
  if (!contract) throw new AppError(404, 'العقد غير موجود', 'CONTRACT_NOT_FOUND');
  if (contract.status !== 'draft') {
    throw new AppError(409, 'يمكن تنشيط العقود المسودة فقط', 'CONTRACT_NOT_DRAFT');
  }
  const otherActive = await Contract.findOne({ employee: contract.employee, status: 'active', _id: { $ne: contract._id } });
  if (otherActive) {
    throw new AppError(409, `يوجد عقد نشط آخر للموظف (${otherActive.contractNumber})`, 'CONTRACT_OVERLAP');
  }

  try {
    const updated = await Contract.findOneAndUpdate(
      { _id: contract._id, status: 'draft' },
      { $set: { status: 'active', approvedBy: actor.id, approvedAt: new Date() } },
      { new: true }
    );
    if (!updated) throw new AppError(409, 'تم تغيير حالة العقد للتو', 'CONTRACT_STATE_CONFLICT');
    await logAudit(req, {
      action: 'hr.contract_activated',
      resource: 'Contract',
      resourceId: String(updated._id),
      metadata: { contractNumber: updated.contractNumber },
    });
    return sanitizeContractForActor(updated.toObject() as unknown as Record<string, unknown>, actor);
  } catch (err) {
    /* Concurrent activations race onto the partial unique index */
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(409, 'يوجد عقد نشط آخر لهذا الموظف', 'CONTRACT_OVERLAP');
    }
    throw err;
  }
}

export async function terminateContract(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  if (!reason || !String(reason).trim()) throw new AppError(400, 'سبب إنهاء العقد مطلوب', 'CONTRACT_TERMINATION_REASON_REQUIRED');
  const updated = await Contract.findOneAndUpdate(
    { _id: id, status: 'active' },
    { $set: { status: 'terminated', terminatedAt: new Date(), terminationReason: String(reason).trim() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'يمكن إنهاء العقود النشطة فقط', 'CONTRACT_NOT_ACTIVE');
  await logAudit(req, {
    action: 'hr.contract_terminated',
    resource: 'Contract',
    resourceId: String(updated._id),
    metadata: { contractNumber: updated.contractNumber },
  });
  return sanitizeContractForActor(updated.toObject() as unknown as Record<string, unknown>, actor);
}

/* ============================================================
 * CONTRACT AMENDMENT / RENEWAL (Phase 15)
 *
 * Amendments are recorded as immutable history on the active contract.
 * They never change the "one active contract" invariant — the same contract
 * document keeps its identity through renewals, only its terms move forward.
 * ============================================================ */

export interface AmendContractPayload {
  type: 'renewal' | 'adjustment' | 'promotion' | 'transfer';
  reason?: string;
  newEndDate?: string | Date | null;
  newBaseSalary?: number;
  newWorkingHoursPerWeek?: number;
  newProbationEndDate?: string | Date | null;
  notes?: string;
}

/**
 * Amend the ACTIVE contract of an employee. A renewal also slides the end
 * date / salary forward. Only active contracts can be amended (draft ones are
 * still editable in place; terminated/expired are historical and immutable).
 */
export async function amendContract(req: AuthRequest, actor: ActorContext, contractId: string, payload: AmendContractPayload) {
  if (!mongoose.isValidObjectId(contractId)) throw new AppError(400, 'معرف العقد غير صحيح', 'INVALID_ID');
  const contract = await Contract.findById(contractId);
  if (!contract) throw new AppError(404, 'العقد غير موجود', 'CONTRACT_NOT_FOUND');
  if (contract.status !== 'active') {
    throw new AppError(409, 'يمكن تعديل العقود النشطة فقط', 'CONTRACT_NOT_ACTIVE');
  }
  if (!['renewal', 'adjustment', 'promotion', 'transfer'].includes(payload.type)) {
    throw new AppError(400, 'نوع التعديل غير صحيح', 'AMENDMENT_INVALID');
  }
  if (payload.type === 'renewal' && !payload.newEndDate) {
    throw new AppError(400, 'تاريخ النهاية الجديد مطلوب للتجديد', 'AMENDMENT_END_DATE_REQUIRED');
  }

  const amendmentNumber = await nextContractAmendmentNumber();
  const set: Record<string, unknown> = {};
  const amendment: Record<string, unknown> = {
    amendmentNumber,
    type: payload.type,
    reason: payload.reason,
    changedBy: actor.id,
    changedAt: new Date(),
    notes: payload.notes,
  };

  if (payload.newEndDate !== undefined && payload.newEndDate !== null) {
    const nd = new Date(String(payload.newEndDate));
    if (Number.isNaN(nd.getTime())) throw new AppError(400, 'تاريخ نهاية غير صحيح', 'AMENDMENT_INVALID_DATE');
    if (contract.startDate && nd.getTime() <= new Date(contract.startDate).getTime()) {
      throw new AppError(400, 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية', 'AMENDMENT_INVALID_DATE');
    }
    amendment.oldEndDate = contract.endDate;
    amendment.newEndDate = nd;
    set.endDate = nd;
    set.renewalDate = nd;
  }
  if (payload.newBaseSalary !== undefined && payload.newBaseSalary !== null) {
    const nb = assertMoney(payload.newBaseSalary, 'الراتب الجديد');
    amendment.oldBaseSalary = contract.baseSalary;
    amendment.newBaseSalary = nb;
    set.baseSalary = nb;
  }
  if (payload.newWorkingHoursPerWeek !== undefined && payload.newWorkingHoursPerWeek !== null) {
    set.workingHoursPerWeek = Math.min(Math.max(Number(payload.newWorkingHoursPerWeek), 1), 60);
  }
  if (payload.newProbationEndDate !== undefined && payload.newProbationEndDate !== null) {
    const pn = new Date(String(payload.newProbationEndDate));
    if (Number.isNaN(pn.getTime())) throw new AppError(400, 'تاريخ نهاية الفترة التجريبية غير صحيح', 'AMENDMENT_INVALID_DATE');
    set.probationEndDate = pn;
  }

  const updated = await Contract.findByIdAndUpdate(
    contract._id,
    { $set: { ...set, updatedBy: actor.id }, $push: { amendments: amendment } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'تعذر تعديل العقد', 'CONTRACT_STATE_CONFLICT');

  await logAudit(req, {
    action: 'hr.contract_amended',
    resource: 'Contract',
    resourceId: String(updated._id),
    metadata: { contractNumber: updated.contractNumber, amendmentType: payload.type, amendmentNumber },
  });

  return sanitizeContractForActor(updated.toObject() as unknown as Record<string, unknown>, actor);
}

/** Convenience wrapper for renewal-only endpoint. */
export async function renewContract(req: AuthRequest, actor: ActorContext, contractId: string, payload: { newEndDate: string | Date; newBaseSalary?: number; reason?: string }) {
  if (!payload.newEndDate) throw new AppError(400, 'تاريخ النهاية الجديد مطلوب', 'AMENDMENT_END_DATE_REQUIRED');
  return amendContract(req, actor, contractId, {
    type: 'renewal',
    reason: payload.reason,
    newEndDate: payload.newEndDate,
    newBaseSalary: payload.newBaseSalary,
  });
}
