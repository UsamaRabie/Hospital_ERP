import mongoose from 'mongoose';
import EmployeeAdvance, { AdvanceStatus } from '../models/EmployeeAdvance';
import Employee from '../models/Employee';
import { nextAdvanceNumber } from './counterService';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { ActorContext, employeeOfActor, requireSelfEmployee, hasPermission } from './hrDto';
import type { AuthRequest } from '../types';
import { PERMISSIONS } from '../constants/permissions';

const ADVANCE_STATUSES: AdvanceStatus[] = ['draft', 'pending', 'approved', 'rejected', 'cancelled'];
const ROUND2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export async function listAdvances(actor: ActorContext, filters: { employee?: string; status?: string }, query: Record<string, unknown>) {
  const canSeeAll = hasPermission(actor, PERMISSIONS.HR_ADVANCES_APPROVE) || hasPermission(actor, PERMISSIONS.HR_ADVANCES_SETTLE) || hasPermission(actor, PERMISSIONS.HR_EMPLOYEES_VIEW);
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (!canSeeAll) {
    const me = await employeeOfActor(actor);
    if (!me) throw new AppError(403, 'لا يوجد ملف موظف مرتبط بحسابك', 'EMPLOYEE_NOT_FOUND');
    filter.employee = me._id;
  } else {
    if (filters.employee && mongoose.isValidObjectId(filters.employee)) filter.employee = filters.employee;
  }
  if (filters.status && ADVANCE_STATUSES.includes(filters.status as AdvanceStatus)) filter.status = filters.status;

  const [docs, total] = await Promise.all([
    EmployeeAdvance.find(filter).populate('employee', 'name employeeCode').sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    EmployeeAdvance.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

export interface CreateAdvancePayload {
  amount: number;
  installments: number;
  reason: string;
  branch?: string;
  employeeId?: string;
}

export async function createAdvance(req: AuthRequest, actor: ActorContext, payload: CreateAdvancePayload) {
  const isAdmin = hasPermission(actor, PERMISSIONS.HR_ADVANCES_APPROVE) || hasPermission(actor, PERMISSIONS.HR_EMPLOYEES_VIEW) || hasPermission(actor, PERMISSIONS.HR_EMPLOYEES_CREATE);
  const employee = isAdmin && payload.employeeId && mongoose.isValidObjectId(payload.employeeId)
    ? await Employee.findById(payload.employeeId)
    : await requireSelfEmployee(actor);
  if (!employee) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');

  const amount = Number(payload.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError(400, 'مبلغ السلفة غير صحيح', 'ADVANCE_INVALID_AMOUNT');
  const installments = Number(payload.installments);
  if (!Number.isFinite(installments) || installments < 1 || installments > 24) {
    throw new AppError(400, 'عدد الأقساط يجب أن يكون بين 1 و 24', 'ADVANCE_INVALID_INSTALLMENTS');
  }
  if (!String(payload.reason || '').trim()) throw new AppError(400, 'سبب السلفة مطلوب', 'ADVANCE_REASON_REQUIRED');

  const advanceNumber = await nextAdvanceNumber();
  const installmentAmount = ROUND2(amount / installments);

  const doc = await EmployeeAdvance.create({
    advanceNumber,
    employee: employee._id,
    branch: payload.branch && mongoose.isValidObjectId(payload.branch) ? payload.branch : undefined,
    amount: ROUND2(amount),
    installments,
    installmentAmount,
    reason: String(payload.reason).trim(),
    status: 'pending',
    requestedBy: actor.id,
  });

  await logAudit(req, {
    action: 'hr.advance_requested',
    resource: 'EmployeeAdvance',
    resourceId: String(doc._id),
    metadata: { advanceNumber, employeeCode: employee.employeeCode, amount: doc.amount },
  });
  return doc;
}

export async function approveAdvance(req: AuthRequest, actor: ActorContext, id: string) {
  const updated = await EmployeeAdvance.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: 'approved', approvedBy: actor.id, approvedAt: new Date() } },
    { new: true }
  ).populate('employee', 'name employeeCode');
  if (!updated) throw new AppError(409, 'يمكن الموافقة على السلف المعلقة فقط', 'ADVANCE_NOT_PENDING');
  await logAudit(req, {
    action: 'hr.advance_approved',
    resource: 'EmployeeAdvance',
    resourceId: String(updated._id),
    metadata: { advanceNumber: updated.advanceNumber },
  });
  return updated;
}

export async function rejectAdvance(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  if (!String(reason || '').trim()) throw new AppError(400, 'سبب الرفض مطلوب', 'ADVANCE_REJECTION_REASON_REQUIRED');
  const updated = await EmployeeAdvance.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: 'rejected', rejectedBy: actor.id, rejectedAt: new Date(), rejectionReason: String(reason).trim() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'يمكن رفض السلف المعلقة فقط', 'ADVANCE_NOT_PENDING');
  await logAudit(req, {
    action: 'hr.advance_rejected',
    resource: 'EmployeeAdvance',
    resourceId: String(updated._id),
    metadata: { advanceNumber: updated.advanceNumber },
  });
  return updated;
}

export async function cancelAdvance(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  const target = await EmployeeAdvance.findById(id);
  if (!target) throw new AppError(404, 'السلفة غير موجودة', 'ADVANCE_NOT_FOUND');
  if (target.status !== 'pending' && target.status !== 'draft') {
    throw new AppError(409, 'يمكن إلغاء السلف المعلقة فقط', 'ADVANCE_NOT_CANCELLABLE');
  }
  const canManage = hasPermission(actor, PERMISSIONS.HR_ADVANCES_APPROVE);
  if (!canManage) {
    const me = await employeeOfActor(actor);
    if (!me || String(me._id) !== String(target.employee)) throw new AppError(403, 'غير مصرح', 'FORBIDDEN');
  }
  const updated = await EmployeeAdvance.findByIdAndUpdate(
    id,
    { $set: { status: 'cancelled', cancellationReason: String(reason || '').trim(), cancelledBy: actor.id, cancelledAt: new Date() } },
    { new: true }
  );
  await logAudit(req, {
    action: 'hr.advance_cancelled',
    resource: 'EmployeeAdvance',
    resourceId: String(id),
    metadata: { advanceNumber: updated?.advanceNumber },
  });
  return updated;
}

/** Net outstanding advance liability for approved-but-not-fully-recovered advances. */
export async function outstandingForEmployee(employeeId: string) {
  const docs = await EmployeeAdvance.find({
    employee: employeeId,
    status: 'approved',
  }).lean();
  return docs.reduce((sum, a) => sum + (a.amount || 0), 0);
}
