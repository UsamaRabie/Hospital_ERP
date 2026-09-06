import mongoose from 'mongoose';
import OvertimeRequest, { OvertimeStatus } from '../models/OvertimeRequest';
import Employee from '../models/Employee';
import { nextOvertimeNumber } from './counterService';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { ActorContext, employeeOfActor, requireSelfEmployee, hasPermission } from './hrDto';
import type { AuthRequest } from '../types';
import { PERMISSIONS } from '../constants/permissions';

const OVERTIME_STATUSES: OvertimeStatus[] = ['draft', 'pending', 'approved', 'rejected', 'cancelled'];

function timeToMinutes(t: string): number {
  const [hh, mm] = String(t).split(':').map(Number);
  return hh * 60 + mm;
}

function minutesBetween(start: string, end: string): number {
  let d = timeToMinutes(end) - timeToMinutes(start);
  if (d < 0) d += 24 * 60; // crosses midnight
  return d;
}

export async function listOvertime(actor: ActorContext, filters: { employee?: string; status?: string; from?: string; to?: string }, query: Record<string, unknown>) {
  /* Non-finance staff can only ever see their OWN overtime rows. */
  const canSeeAll = hasPermission(actor, PERMISSIONS.HR_OVERTIME_APPROVE) || hasPermission(actor, PERMISSIONS.HR_EMPLOYEES_VIEW);
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (!canSeeAll) {
    const me = await employeeOfActor(actor);
    if (!me) throw new AppError(403, 'لا يوجد ملف موظف مرتبط بحسابك', 'EMPLOYEE_NOT_FOUND');
    filter.employee = me._id;
  } else {
    if (filters.employee && mongoose.isValidObjectId(filters.employee)) filter.employee = filters.employee;
  }
  if (filters.status && OVERTIME_STATUSES.includes(filters.status as OvertimeStatus)) filter.status = filters.status;
  if (filters.from || filters.to) {
    const from = filters.from ? new Date(filters.from) : undefined;
    const to = filters.to ? new Date(filters.to) : undefined;
    if (from && !Number.isNaN(from.getTime())) filter.date = { $gte: from };
    if (to && !Number.isNaN(to.getTime())) filter.date = { ...(filter.date as Record<string, unknown>), $lte: to };
  }

  const [docs, total] = await Promise.all([
    OvertimeRequest.find(filter).populate('employee', 'name employeeCode').sort({ date: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    OvertimeRequest.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

export async function getOvertime(actor: ActorContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const doc = await OvertimeRequest.findById(id).populate('employee', 'name employeeCode').lean();
  if (!doc) throw new AppError(404, 'طلب العمل الإضافي غير موجود', 'OVERTIME_NOT_FOUND');
  const canSeeAll = hasPermission(actor, PERMISSIONS.HR_OVERTIME_APPROVE) || hasPermission(actor, PERMISSIONS.HR_EMPLOYEES_VIEW);
  if (!canSeeAll) {
    const me = await employeeOfActor(actor);
    if (!me || String(me._id) !== String(doc.employee)) {
      throw new AppError(403, 'غير مصرح بالاطلاع على هذا الطلب', 'FORBIDDEN');
    }
  }
  return doc;
}

export interface CreateOvertimePayload {
  date: string;
  startTime: string;
  endTime: string;
  reason: string;
  branch?: string;
  shift?: string;
  employeeId?: string; // optional — admin acting on behalf (scoped to permission)
  crossesMidnight?: boolean;
}

export async function createOvertime(req: AuthRequest, actor: ActorContext, payload: CreateOvertimePayload) {
  const isAdmin = hasPermission(actor, PERMISSIONS.HR_OVERTIME_APPROVE) || hasPermission(actor, PERMISSIONS.HR_EMPLOYEES_VIEW) || hasPermission(actor, PERMISSIONS.HR_EMPLOYEES_CREATE);
  const employee = isAdmin && payload.employeeId && mongoose.isValidObjectId(payload.employeeId)
    ? await Employee.findById(payload.employeeId)
    : await requireSelfEmployee(actor);
  if (!employee) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');

  const date = new Date(String(payload.date));
  if (Number.isNaN(date.getTime())) throw new AppError(400, 'تاريخ غير صحيح', 'OVERTIME_INVALID_DATE');
  const startTime = String(payload.startTime);
  const endTime = String(payload.endTime);
  const minutes = minutesBetween(startTime, endTime);
  if (minutes <= 0) throw new AppError(400, 'الفترة الزمنية غير صحيحة', 'OVERTIME_INVALID_RANGE');
  if (!String(payload.reason || '').trim()) throw new AppError(400, 'سبب طلب العمل الإضافي مطلوب', 'OVERTIME_REASON_REQUIRED');

  const overtimeNumber = await nextOvertimeNumber();
  const doc = await OvertimeRequest.create({
    overtimeNumber,
    employee: employee._id,
    branch: payload.branch && mongoose.isValidObjectId(payload.branch) ? payload.branch : undefined,
    shift: payload.shift && mongoose.isValidObjectId(payload.shift) ? payload.shift : undefined,
    date,
    startTime,
    endTime,
    requestedMinutes: minutes,
    reason: String(payload.reason).trim(),
    status: 'pending',
    requestedBy: actor.id,
  });

  await logAudit(req, {
    action: 'hr.overtime_requested',
    resource: 'OvertimeRequest',
    resourceId: String(doc._id),
    metadata: { overtimeNumber, employeeCode: employee.employeeCode, minutes },
  });
  return doc;
}

export async function approveOvertime(req: AuthRequest, actor: ActorContext, id: string, approvedDays?: string) {
  const updated = await OvertimeRequest.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: 'approved', approvedBy: actor.id, approvedAt: new Date() } },
    { new: true }
  ).populate('employee', 'name employeeCode');
  if (!updated) throw new AppError(409, 'يمكن الموافقة على الطلبات المعلقة فقط', 'OVERTIME_NOT_PENDING');
  await logAudit(req, {
    action: 'hr.overtime_approved',
    resource: 'OvertimeRequest',
    resourceId: String(updated._id),
    metadata: { overtimeNumber: updated.overtimeNumber },
  });
  return updated;
}

export async function rejectOvertime(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  if (!String(reason || '').trim()) throw new AppError(400, 'سبب الرفض مطلوب', 'OVERTIME_REJECTION_REASON_REQUIRED');
  const updated = await OvertimeRequest.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: 'rejected', rejectedBy: actor.id, rejectedAt: new Date(), rejectionReason: String(reason).trim() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'يمكن رفض الطلبات المعلقة فقط', 'OVERTIME_NOT_PENDING');
  await logAudit(req, {
    action: 'hr.overtime_rejected',
    resource: 'OvertimeRequest',
    resourceId: String(updated._id),
    metadata: { overtimeNumber: updated.overtimeNumber },
  });
  return updated;
}

export async function cancelOvertime(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  const target = await OvertimeRequest.findById(id);
  if (!target) throw new AppError(404, 'الطلب غير موجود', 'OVERTIME_NOT_FOUND');
  if (target.status !== 'pending' && target.status !== 'draft') {
    throw new AppError(409, 'يمكن إلغاء الطلبات المعلقة فقط', 'OVERTIME_NOT_CANCELLABLE');
  }
  const canManage = hasPermission(actor, PERMISSIONS.HR_OVERTIME_APPROVE);
  if (!canManage) {
    const me = await employeeOfActor(actor);
    if (!me || String(me._id) !== String(target.employee)) throw new AppError(403, 'غير مصرح', 'FORBIDDEN');
  }
  const updated = await OvertimeRequest.findByIdAndUpdate(
    id,
    { $set: { status: 'cancelled', cancellationReason: String(reason || '').trim(), cancelledBy: actor.id, cancelledAt: new Date() } },
    { new: true }
  );
  await logAudit(req, {
    action: 'hr.overtime_cancelled',
    resource: 'OvertimeRequest',
    resourceId: String(id),
    metadata: { overtimeNumber: updated?.overtimeNumber },
  });
  return updated;
}

