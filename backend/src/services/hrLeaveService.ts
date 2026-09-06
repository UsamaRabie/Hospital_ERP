import mongoose from 'mongoose';
import LeaveType from '../models/LeaveType';
import LeaveBalance from '../models/LeaveBalance';
import LeaveRequest from '../models/LeaveRequest';
import Employee from '../models/Employee';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { ActorContext, requireSelfEmployee, hasPermission } from './hrDto';
import type { AuthRequest } from '../types';
import { countLeaveDays } from '../utils/payrollMath';
import { resolveScheduleForDate, holidaysInRange, riyadhDateOnly } from './hrAttendanceService';

/* ============================================================
 * LEAVE TYPES
 * ============================================================ */

export async function listLeaveTypes(query: Record<string, unknown>) {
  const filter: Record<string, unknown> = {};
  if (typeof query.active === 'boolean') filter.active = query.active;
  return LeaveType.find(filter).sort({ code: 1 }).limit(100).lean();
}

export async function createLeaveType(payload: Record<string, unknown>) {
  const code = String(payload.code ?? '').trim().toLowerCase();
  if (!code || !payload.name) throw new AppError(400, 'الرمز والاسم مطلوبان', 'LEAVE_TYPE_INVALID');
  if (await LeaveType.findOne({ code })) throw new AppError(409, 'رمز نوع الإجازة مستخدم مسبقاً', 'LEAVE_TYPE_CODE_CONFLICT');
  return (
    await LeaveType.create({
      code,
      name: String(payload.name).trim(),
      paid: payload.paid === true,
      requiresApproval: payload.requiresApproval !== false,
      maxDays: payload.maxDays ? Number(payload.maxDays) : undefined,
      active: payload.active === false ? false : true,
    })
  ).toObject();
}

export async function updateLeaveType(id: string, payload: Record<string, unknown>) {
  const updates: Record<string, unknown> = {};
  if (payload.name !== undefined) updates.name = String(payload.name);
  if (payload.paid !== undefined) updates.paid = !!payload.paid;
  if (payload.requiresApproval !== undefined) updates.requiresApproval = !!payload.requiresApproval;
  if (payload.maxDays !== undefined) updates.maxDays = payload.maxDays ? Number(payload.maxDays) : null;
  if (payload.active !== undefined) updates.active = !!payload.active;
  const leaveType = await LeaveType.findByIdAndUpdate(id, updates, { new: true });
  if (!leaveType) throw new AppError(404, 'نوع الإجازة غير موجود', 'LEAVE_TYPE_NOT_FOUND');
  return leaveType.toObject();
}

/* ============================================================
 * LEAVE BALANCES
 * ============================================================ */

export async function listLeaveBalances(
  actor: ActorContext,
  filters: { employee?: string; year?: string }
): Promise<{ items: Record<string, unknown>[]; year: number }> {
  let employeeFilter = filters.employee;
  /* Without hr.leave.view a caller sees ONLY their own balances */
  if (!hasPermission(actor, 'hr.leave.view')) {
    const self = await requireSelfEmployee(actor);
    employeeFilter = String(self._id);
  }
  const year = filters.year ? Number(filters.year) : new Date().getFullYear();
  if (employeeFilter && !mongoose.isValidObjectId(employeeFilter)) {
    throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  }
  const filter: Record<string, unknown> = { year };
  if (employeeFilter) filter.employee = employeeFilter;

  const items = await LeaveBalance.find(filter)
    .populate('leaveType', 'code name paid')
    .populate('employee', 'name employeeCode')
    .sort({ employee: 1 })
    .limit(200)
    .lean();

  /* remaining is ALWAYS derived here — never trusted from storage */
  const shaped = items.map((b) => ({
    ...b,
    remainingDays:
      Number(b.allocatedDays) + Number(b.carryOverDays) - Number(b.usedDays) - Number(b.pendingDays),
  }));
  return { items: shaped, year };
}

/** Explicit allocation by HR — upsert semantics per {employee,type,year}. */
export async function allocateBalance(
  req: AuthRequest,
  actor: ActorContext,
  payload: { employee: string; leaveTypeId: string; year: number; allocatedDays: number; carryOverDays?: number }
) {
  if (!mongoose.isValidObjectId(payload.employee) || !mongoose.isValidObjectId(payload.leaveTypeId)) {
    throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  }
  const allocated = Math.floor(Number(payload.allocatedDays));
  if (!Number.isFinite(allocated) || allocated < 0 || allocated > 365) {
    throw new AppError(400, 'قيمة الرصيد غير صحيحة', 'LEAVE_BALANCE_INVALID');
  }
  const carryOver = Math.max(Math.floor(Number(payload.carryOverDays) || 0), 0);

  const balance = await LeaveBalance.findOneAndUpdate(
    { employee: payload.employee, leaveType: payload.leaveTypeId, year: payload.year },
    { $set: { allocatedDays: allocated, carryOverDays: carryOver }, $setOnInsert: { createdBy: actor.id } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  await logAudit(req, {
    action: 'hr.leave_balance_allocated',
    resource: 'LeaveBalance',
    resourceId: String(balance._id),
    metadata: { year: payload.year, allocatedDays: allocated, carryOverDays: carryOver },
  });
  return balance.toObject();
}

/* ============================================================
 * LEAVE REQUESTS
 * ============================================================ */

const MAX_LEAVE_RANGE_DAYS = 60;

async function workingDaysOfWeekSet(employeeId: mongoose.Types.ObjectId): Promise<Set<number> | undefined> {
  const schedule = await resolveScheduleForDate(employeeId, new Date());
  if (!schedule) return undefined;
  const dayIndex: Record<string, number> = {
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  };
  return new Set(schedule.daysOfWeek.map((d) => dayIndex[d]));
}

export interface SubmitLeavePayload {
  employeeId?: string; // only honored for HR_LEAVE_APPROVE holders
  leaveTypeId: string;
  startDate: Date | string;
  endDate: Date | string;
  reason: string;
}

/**
 * Submission atomically RESERVES pending days on the balance via a guarded
 * $expr filter — concurrent submissions can never jointly exceed allocation.
 * Unpaid types bypass balances entirely.
 */
export async function submitLeaveRequest(req: AuthRequest, actor: ActorContext, payload: SubmitLeavePayload) {
  if (!mongoose.isValidObjectId(payload.leaveTypeId)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const leaveType = await LeaveType.findById(payload.leaveTypeId);
  if (!leaveType || !leaveType.active) throw new AppError(400, 'نوع الإجازة غير متاح', 'LEAVE_TYPE_NOT_FOUND');

  let employeeDoc;
  if (payload.employeeId && hasPermission(actor, 'hr.leave.approve')) {
    if (!mongoose.isValidObjectId(payload.employeeId)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
    employeeDoc = await Employee.findById(payload.employeeId);
    if (!employeeDoc) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');
  } else {
    employeeDoc = await requireSelfEmployee(actor);
  }

  const startRaw = new Date(payload.startDate);
  const endRaw = new Date(payload.endDate);
  const start = new Date(Date.UTC(startRaw.getUTCFullYear(), startRaw.getUTCMonth(), startRaw.getUTCDate()));
  const end = new Date(Date.UTC(endRaw.getUTCFullYear(), endRaw.getUTCMonth(), endRaw.getUTCDate()));
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new AppError(400, 'تواريخ الإجازة غير صحيحة', 'LEAVE_DATES_INVALID');
  }
  if (end.getTime() < start.getTime()) throw new AppError(400, 'تاريخ النهاية قبل البداية', 'LEAVE_DATES_INVALID');
  if (start.getTime() < riyadhDateOnly().getTime() - 86_400_000) {
    throw new AppError(400, 'لا طلب إجازة بماضٍ', 'LEAVE_DATES_INVALID');
  }

  const reason = String(payload.reason ?? '').trim();
  if (reason.length < 5) throw new AppError(400, 'سبب الإجازة مطلوب', 'LEAVE_REASON_REQUIRED');

  /* Server-side day counting: holidays + scheduled off-days never charge balance */
  const holidays = await holidaysInRange(start, end, employeeDoc.branch ?? null);
  const holidaySet = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
  const working = await workingDaysOfWeekSet(employeeDoc._id as mongoose.Types.ObjectId);
  let breakdown;
  try {
    breakdown = countLeaveDays({ startDate: start, endDate: end, holidayIsoDates: holidaySet, workingDaysOfWeek: working, maxCalendarDays: MAX_LEAVE_RANGE_DAYS });
  } catch {
    throw new AppError(400, `الحد الأقصى لمدة الطلب ${MAX_LEAVE_RANGE_DAYS} يوماً`, 'LEAVE_RANGE_TOO_LONG');
  }
  const requestedDays = breakdown.chargedDays;
  if (requestedDays < 1) throw new AppError(400, 'لا توجد أيام محتسبة ضمن الطلب', 'LEAVE_DATES_INVALID');
  if (leaveType.maxDays && requestedDays > leaveType.maxDays) {
    throw new AppError(400, `الحد الأقصى لهذا النوع ${leaveType.maxDays} يوماً`, 'LEAVE_BALANCE_EXCEEDED');
  }

  /* Overlap vs own pending/approved requests */
  const overlapping = await LeaveRequest.findOne({
    employee: employeeDoc._id,
    status: { $in: ['pending', 'approved'] },
    startDate: { $lte: end },
    endDate: { $gte: start },
  });
  if (overlapping) throw new AppError(409, 'يتقاطع الطلب مع إجازة قائمة', 'LEAVE_OVERLAP');

  /* Reserve pending days atomically for PAID types */
  const year = start.getUTCFullYear();
  if (leaveType.paid) {
    const balance = await LeaveBalance.findOne({ employee: employeeDoc._id, leaveType: leaveType._id, year });
    if (!balance) throw new AppError(400, 'لا يوجد رصيد مخصص لهذا النوع', 'LEAVE_BALANCE_NOT_FOUND');

    const reserved = await LeaveBalance.findOneAndUpdate(
      {
        _id: balance._id,
        $expr: {
          $lte: [
            { $add: ['$usedDays', '$pendingDays', requestedDays] },
            { $add: ['$allocatedDays', '$carryOverDays'] },
          ],
        },
      },
      { $inc: { pendingDays: requestedDays } },
      { new: true }
    );
    if (!reserved) throw new AppError(409, 'الرصيد لا يكفي لمدة الطلب', 'LEAVE_BALANCE_EXCEEDED');
  }

  try {
    const request = await LeaveRequest.create({
      employee: employeeDoc._id,
      leaveType: leaveType._id,
      year,
      startDate: start,
      endDate: end,
      requestedDays,
      breakdown,
      paid: leaveType.paid,
      reason,
      status: 'pending',
      requestedBy: actor.id,
    });
    await logAudit(req, {
      action: 'hr.leave_requested',
      resource: 'LeaveRequest',
      resourceId: String(request._id),
      metadata: { employeeCode: employeeDoc.employeeCode, typeCode: leaveType.code, requestedDays },
    });
    return request.toObject();
  } catch (err) {
    /* Compensate the reservation if the insert failed for any reason */
    if (leaveType.paid) {
      await LeaveBalance.updateOne(
        { employee: employeeDoc._id, leaveType: leaveType._id, year, pendingDays: { $gte: requestedDays } },
        { $inc: { pendingDays: -requestedDays } }
      );
    }
    throw err;
  }
}

/** Approver identity + self-approval policy in one place. */
function assertApproverOk(actor: ActorContext, requestedBy: string) {
  if (!hasPermission(actor, 'hr.leave.approve')) throw new AppError(403, 'غير مصرح باعتماد الإجازات', 'NOT_AUTHORIZED');
  if (String(requestedBy) === actor.id && actor.role !== 'hospital_admin' && actor.role !== 'admin') {
    throw new AppError(403, 'لا يمكن اعتماد طلبك بنفسك', 'SELF_APPROVAL_NOT_ALLOWED');
  }
}

export async function approveLeaveRequest(req: AuthRequest, actor: ActorContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const request = await LeaveRequest.findById(id);
  if (!request) throw new AppError(404, 'طلب الإجازة غير موجود', 'LEAVE_REQUEST_NOT_FOUND');
  assertApproverOk(actor, String(request.requestedBy));

  if (request.status === 'approved') throw new AppError(409, 'الطلب معتمد مسبقاً', 'LEAVE_ALREADY_APPROVED');
  if (request.status !== 'pending') {
    throw new AppError(409, `لا يمكن اعتماد طلب حالته ${request.status}`, 'LEAVE_STATE_INVALID');
  }

  /* Paid leave: consume FIRST (guarded), flip SECOND; compensate on race loss.
     Submission reserved pendingDays under the invariant
     usedDays + pendingDays ≤ allocatedDays + carryOverDays, and moving days
     from pending→used preserves that sum — so guarding on pendingDays≥d is
     sufficient and cannot overdraw. */
  if (request.paid) {
    const consumed = await LeaveBalance.findOneAndUpdate(
      {
        employee: request.employee,
        leaveType: request.leaveType,
        year: request.year,
        pendingDays: { $gte: request.requestedDays },
      },
      { $inc: { usedDays: request.requestedDays, pendingDays: -request.requestedDays } },
      { new: true }
    );
    if (!consumed) {
      /* Distinguish "another approver beat us" from a genuine shortfall */
      const fresh = await LeaveRequest.findById(id).select('status').lean();
      if (!fresh || fresh.status !== 'pending') {
        throw new AppError(409, 'تم البت في الطلب بالفعل', 'LEAVE_ALREADY_DECIDED');
      }
      throw new AppError(409, 'الرصيد لم يعد كافياً', 'LEAVE_BALANCE_EXCEEDED');
    }

    const flipped = await LeaveRequest.findOneAndUpdate(
      { _id: request._id, status: 'pending' },
      { $set: { status: 'approved', approvedBy: actor.id, approvedAt: new Date() } },
      { new: true }
    );
    if (!flipped) {
      /* Another approver won — release our consumption exactly */
      await LeaveBalance.updateOne(
        { employee: request.employee, leaveType: request.leaveType, year: request.year, usedDays: { $gte: request.requestedDays } },
        { $inc: { usedDays: -request.requestedDays, pendingDays: request.requestedDays } }
      );
      throw new AppError(409, 'الطلب معتمد مسبقاً', 'LEAVE_ALREADY_APPROVED');
    }
    await logAudit(req, {
      action: 'hr.leave_approved',
      resource: 'LeaveRequest',
      resourceId: id,
      metadata: { requestedDays: request.requestedDays },
    });
    return flipped.toObject();
  }

  /* Unpaid leave needs no balance movement */
  const flipped = await LeaveRequest.findOneAndUpdate(
    { _id: request._id, status: 'pending' },
    { $set: { status: 'approved', approvedBy: actor.id, approvedAt: new Date() } },
    { new: true }
  );
  if (!flipped) throw new AppError(409, 'الطلب معتمد مسبقاً أو تم تغييره', 'LEAVE_ALREADY_APPROVED');
  await logAudit(req, { action: 'hr.leave_approved', resource: 'LeaveRequest', resourceId: id, metadata: { unpaid: true } });
  return flipped.toObject();
}

export async function rejectLeaveRequest(req: AuthRequest, actor: ActorContext, id: string, rejectionReason: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const request = await LeaveRequest.findById(id);
  if (!request) throw new AppError(404, 'طلب الإجازة غير موجود', 'LEAVE_REQUEST_NOT_FOUND');
  assertApproverOk(actor, String(request.requestedBy));
  const reason = String(rejectionReason ?? '').trim();
  if (reason.length < 3) throw new AppError(400, 'سبب الرفض مطلوب', 'LEAVE_REJECTION_REASON_REQUIRED');

  if (request.status === 'rejected') throw new AppError(409, 'الطلب مرفوض مسبقاً', 'LEAVE_ALREADY_REJECTED');
  if (request.status !== 'pending') throw new AppError(409, 'لا يمكن رفض طلب غير معلق', 'LEAVE_STATE_INVALID');

  const flipped = await LeaveRequest.findOneAndUpdate(
    { _id: request._id, status: 'pending' },
    { $set: { status: 'rejected', rejectedBy: actor.id, rejectedAt: new Date(), rejectionReason: reason } },
    { new: true }
  );
  if (!flipped) throw new AppError(409, 'تم تغيير حالة الطلب للتو', 'LEAVE_STATE_INVALID');

  if (request.paid) {
    await LeaveBalance.updateOne(
      { employee: request.employee, leaveType: request.leaveType, year: request.year, pendingDays: { $gte: request.requestedDays } },
      { $inc: { pendingDays: -request.requestedDays } }
    );
  }
  await logAudit(req, { action: 'hr.leave_rejected', resource: 'LeaveRequest', resourceId: id, metadata: {} });
  return flipped.toObject();
}

export async function cancelLeaveRequest(req: AuthRequest, actor: ActorContext, id: string, cancellationReason: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const request = await LeaveRequest.findById(id);
  if (!request) throw new AppError(404, 'طلب الإجازة غير موجود', 'LEAVE_REQUEST_NOT_FOUND');

  const isOwner = String(request.requestedBy) === actor.id;
  const canDecide = isOwner || hasPermission(actor, 'hr.leave.approve');
  if (!canDecide) throw new AppError(403, 'غير مصرح بإلغاء هذا الطلب', 'NOT_AUTHORIZED');
  const reason = String(cancellationReason ?? '').trim();
  if (reason.length < 3) throw new AppError(400, 'سبب الإلغاء مطلوب', 'LEAVE_CANCELLATION_REASON_REQUIRED');

  if (request.status === 'cancelled') throw new AppError(409, 'الطلب ملغى مسبقاً', 'LEAVE_STATE_INVALID');
  if (!['pending', 'approved'].includes(request.status)) {
    throw new AppError(409, 'لا يمكن إلغاء طلب بهذه الحالة', 'LEAVE_STATE_INVALID');
  }

  const flipped = await LeaveRequest.findOneAndUpdate(
    { _id: request._id, status: request.status },
    {
      $set: {
        status: 'cancelled',
        cancellationReason: reason,
        cancelledBy: actor.id,
        cancelledAt: new Date(),
      },
    },
    { new: true }
  );
  if (!flipped) throw new AppError(409, 'تم تغيير حالة الطلب للتو', 'LEAVE_STATE_INVALID');

  /* Approved paid leave restores used days; pending releases reservations */
  if (request.paid) {
    if (request.status === 'approved') {
      await LeaveBalance.updateOne(
        { employee: request.employee, leaveType: request.leaveType, year: request.year, usedDays: { $gte: request.requestedDays } },
        { $inc: { usedDays: -request.requestedDays } }
      );
    } else {
      await LeaveBalance.updateOne(
        { employee: request.employee, leaveType: request.leaveType, year: request.year, pendingDays: { $gte: request.requestedDays } },
        { $inc: { pendingDays: -request.requestedDays } }
      );
    }
  }

  await logAudit(req, {
    action: 'hr.leave_cancelled',
    resource: 'LeaveRequest',
    resourceId: id,
    metadata: { previousStatus: request.status },
  });
  return flipped.toObject();
}

export async function listLeaveRequests(actor: ActorContext, filters: { employee?: string; status?: string }, query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (!hasPermission(actor, 'hr.leave.view')) {
    const self = await requireSelfEmployee(actor);
    filter.employee = self._id;
  } else if (filters.employee && mongoose.isValidObjectId(filters.employee)) {
    filter.employee = filters.employee;
  }
  if (filters.status && ['draft','pending','approved','rejected','cancelled'].includes(filters.status)) filter.status = filters.status;

  const [docs, total] = await Promise.all([
    LeaveRequest.find(filter)
      .populate('employee', 'name employeeCode')
      .populate('leaveType', 'code name paid')
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    LeaveRequest.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}
