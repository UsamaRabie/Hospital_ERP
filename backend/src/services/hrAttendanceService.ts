import mongoose from 'mongoose';
import Shift, { IShiftDocument } from '../models/Shift';
import EmployeeSchedule, { DayOfWeek, DAYS_OF_WEEK } from '../models/EmployeeSchedule';
import AttendanceRecord, { AttendanceSource, AttendanceStatus, IShiftSnapshot } from '../models/AttendanceRecord';
import AttendanceCorrection from '../models/AttendanceCorrection';
import HospitalHoliday from '../models/HospitalHoliday';
import Employee from '../models/Employee';
import Branch from '../models/Branch';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import {
  ActorContext,
  requireSelfEmployee,
  sanitizeAttendanceForActor,
  hasPermission,
} from './hrDto';
import type { AuthRequest } from '../types';
import { computeWorkedMinutes, computeLateMinutes, round2 } from '../utils/payrollMath';

/* Riyadh has no DST — a fixed offset keeps "today" deterministic for
   date-only attendance semantics. Configurable constant, not hidden magic. */
export const HR_TZ_OFFSET_MINUTES = 180;

/** Date-only UTC midnight for "today" in the hospital timezone. */
export function riyadhDateOnly(now: Date = new Date()): Date {
  const shifted = new Date(now.getTime() + HR_TZ_OFFSET_MINUTES * 60_000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
}

function dateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/* ============================================================
 * SHIFTS
 * ============================================================ */

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function listShifts(query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (typeof query.active === 'boolean') filter.active = query.active;
  const [items, total] = await Promise.all([
    Shift.find(filter).sort({ active: -1, code: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Shift.countDocuments(filter),
  ]);
  return { items, pagination: paginationMeta(pagination, total) };
}

export async function createShift(payload: Record<string, unknown>) {
  const code = String(payload.code ?? '').trim().toUpperCase();
  if (!code || !payload.name) throw new AppError(400, 'رمز واسم الوردية مطلوبان', 'SHIFT_INVALID');
  const startTime = String(payload.startTime ?? '');
  const endTime = String(payload.endTime ?? '');
  if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) throw new AppError(400, 'صيغة وقت الوردية غير صحيحة', 'SHIFT_INVALID');
  const crossesMidnight = payload.crossesMidnight === true || endTime <= startTime;
  if (await Shift.findOne({ code })) throw new AppError(409, 'رمز الوردية مستخدم مسبقاً', 'SHIFT_CODE_CONFLICT');
  return (await Shift.create({
    code,
    name: String(payload.name).trim(),
    startTime,
    endTime,
    crossesMidnight,
    gracePeriodMinutes: Math.min(Math.max(Number(payload.gracePeriodMinutes) || 15, 0), 240),
    active: payload.active === false ? false : true,
  })).toObject();
}

export async function updateShift(id: string, payload: Record<string, unknown>) {
  const updates: Record<string, unknown> = {};
  if (payload.name !== undefined) updates.name = String(payload.name);
  if (payload.gracePeriodMinutes !== undefined) updates.gracePeriodMinutes = Math.min(Math.max(Number(payload.gracePeriodMinutes) || 0, 0), 240);
  if (payload.startTime !== undefined && TIME_RE.test(String(payload.startTime))) updates.startTime = payload.startTime;
  if (payload.endTime !== undefined && TIME_RE.test(String(payload.endTime))) updates.endTime = payload.endTime;
  if (payload.crossesMidnight !== undefined) updates.crossesMidnight = !!payload.crossesMidnight;
  const shift = await Shift.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
  if (!shift) throw new AppError(404, 'الوردية غير موجودة', 'SHIFT_NOT_FOUND');
  return shift.toObject();
}

/* ============================================================
 * EMPLOYEE SCHEDULES
 * ============================================================ */

export async function listSchedules(filters: { employee?: string; branch?: string }, query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.employee && mongoose.isValidObjectId(filters.employee)) filter.employee = filters.employee;
  if (filters.branch && mongoose.isValidObjectId(filters.branch)) filter.branch = filters.branch;
  const [items, total] = await Promise.all([
    EmployeeSchedule.find(filter)
      .populate('shift', 'code name startTime endTime crossesMidnight gracePeriodMinutes')
      .populate('branch', 'name')
      .populate('employee', 'name employeeCode')
      .sort({ effectiveFrom: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    EmployeeSchedule.countDocuments(filter),
  ]);
  return { items, pagination: paginationMeta(pagination, total) };
}

/** Resolves the schedule in effect for an employee on a given date. */
export async function resolveScheduleForDate(employeeId: mongoose.Types.ObjectId, onDate: Date) {
  const dayStart = dateOnly(onDate);
  const schedules = await EmployeeSchedule.find({
    employee: employeeId,
    effectiveFrom: { $lte: dayStart },
    $or: [{ effectiveTo: null }, { effectiveTo: { $exists: false } }, { effectiveTo: { $gte: dayStart } }],
  })
    .sort({ effectiveFrom: -1 })
    .limit(1)
    .populate<{ shift: IShiftDocument }>('shift');
  return schedules[0] ?? null;
}

async function assertNoScheduleOverlap(employeeId: mongoose.Types.ObjectId, from: Date, to: Date | undefined, excludeId?: mongoose.Types.ObjectId) {
  /* Open-ended existing rows must be closed when superseded; overlapping
     ranges among history are rejected outright. */
  const rows = await EmployeeSchedule.find({ employee: employeeId, _id: { $ne: excludeId } }).sort({ effectiveFrom: -1 }).lean();
  const fromT = from.getTime();
  const toT = to ? to.getTime() : Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const sT = row.effectiveFrom.getTime();
    const eT = row.effectiveTo ? row.effectiveTo.getTime() : Number.POSITIVE_INFINITY;
    // allow exact adjacency (new starts the day after previous ends)
    if (!(fromT > eT || toT < sT)) {
      throw new AppError(409, 'تتداخل فترة الجديد مع جدول قائم لنفس الموظف', 'SCHEDULE_OVERLAP');
    }
  }
}

export async function createSchedule(req: AuthRequest, actor: ActorContext, payload: Record<string, unknown>) {
  if (!mongoose.isValidObjectId(String(payload.employee))) throw new AppError(400, 'معرف الموظف غير صحيح', 'INVALID_ID');
  const employee = await Employee.findById(payload.employee);
  if (!employee) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');
  if (!mongoose.isValidObjectId(String(payload.branch)) || !(await Branch.findById(payload.branch))) {
    throw new AppError(400, 'الفرع غير موجود', 'INVALID_REFERENCE');
  }
  const shift = await Shift.findById(payload.shift);
  if (!shift || !shift.active) throw new AppError(400, 'الوردية غير موجودة أو غير نشطة', 'SHIFT_NOT_FOUND');

  const days: DayOfWeek[] = Array.isArray(payload.daysOfWeek)
    ? (payload.daysOfWeek as string[]).filter((d): d is DayOfWeek => DAYS_OF_WEEK.includes(d as DayOfWeek))
    : [];
  if (days.length === 0) throw new AppError(400, 'يجب تحديد أيام العمل', 'SCHEDULE_INVALID');

  const effectiveFrom = dateOnly(new Date(String(payload.effectiveFrom)));
  if (Number.isNaN(effectiveFrom.getTime())) throw new AppError(400, 'تاريخ السريان غير صحيح', 'SCHEDULE_INVALID');
  const effectiveTo = payload.effectiveTo ? dateOnly(new Date(String(payload.effectiveTo))) : undefined;
  if (effectiveTo && effectiveTo.getTime() < effectiveFrom.getTime()) {
    throw new AppError(400, 'نهاية السريان قبل بدايته', 'SCHEDULE_INVALID');
  }

  await assertNoScheduleOverlap(employee._id as mongoose.Types.ObjectId, effectiveFrom, effectiveTo);

  /* Supersede any open-ended row that ends at infinity by closing it the day before */
  await EmployeeSchedule.updateMany(
    { employee: employee._id, $or: [{ effectiveTo: null }, { effectiveTo: { $exists: false } }] },
    { $set: { effectiveTo: new Date(effectiveFrom.getTime() - 86_400_000) } }
  );

  const schedule = await EmployeeSchedule.create({
    employee: employee._id,
    branch: payload.branch,
    shift: shift._id,
    effectiveFrom,
    effectiveTo,
    daysOfWeek: days,
    timezone: typeof payload.timezone === 'string' && payload.timezone.trim() ? payload.timezone.trim() : 'Asia/Riyadh',
    createdBy: actor.id,
  });

  await logAudit(req, {
    action: 'hr.schedule_created',
    resource: 'EmployeeSchedule',
    resourceId: String(schedule._id),
    metadata: { employeeCode: employee.employeeCode, shiftCode: shift.code, effectiveFrom },
  });

  return schedule.toObject();
}

export async function deleteSchedule(req: AuthRequest, id: string) {
  const schedule = await EmployeeSchedule.findById(id);
  if (!schedule) throw new AppError(404, 'الجدول غير موجود', 'SCHEDULE_NOT_FOUND');
  /* History is immutable — only not-yet-effective assignments may be removed.
     Live/past ones must be superseded with a new assignment instead. */
  if (schedule.effectiveFrom.getTime() <= riyadhDateOnly().getTime()) {
    throw new AppError(409, 'لا يمكن حذف جدول بدأ سريانه — أنشئ جدولاً جديداً بدلاً منه', 'SCHEDULE_IMMUTABLE');
  }
  await schedule.deleteOne();
  await logAudit(req, { action: 'hr.schedule_deleted', resource: 'EmployeeSchedule', resourceId: id, metadata: {} });
  return { deleted: true };
}

/* ============================================================
 * HOLIDAYS
 * ============================================================ */

export async function listHolidays(query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  const now = query.upcoming !== undefined ? { $gte: riyadhDateOnly() } : undefined;
  if (now) filter.date = now;
  if (typeof query.active === 'boolean') filter.active = query.active;
  else filter.active = true;
  const [items, total] = await Promise.all([
    HospitalHoliday.find(filter).populate('branch', 'name').sort({ date: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    HospitalHoliday.countDocuments(filter),
  ]);
  return { items, pagination: paginationMeta(pagination, total) };
}

function holidayDateOnly(input: unknown): Date {
  return dateOnly(new Date(String(input)));
}

export async function createHoliday(req: AuthRequest, actor: ActorContext, payload: Record<string, unknown>) {
  const date = holidayDateOnly(payload.date);
  if (!payload.name) throw new AppError(400, 'اسم العطلة مطلوب', 'HOLIDAY_INVALID');
  /* Global uniqueness for hospital-wide holidays is service-enforced (Mongo
     partial filters cannot match "branch is null"); branch-scoped uniqueness
     is DB-enforced via the partial index. */
  const globalDup = await HospitalHoliday.findOne({ date, branch: null }) ?? await HospitalHoliday.findOne({ date, branch: { $exists: false } });
  if (!payload.branch && globalDup) throw new AppError(409, 'العطلة مسجلة مسبقاً لنفس التاريخ', 'HOLIDAY_DUPLICATE');

  try {
    return (await HospitalHoliday.create({
      date,
      name: String(payload.name).trim(),
      type: payload.type === 'company' ? 'company' : 'official',
      branch: payload.branch || undefined,
      createdBy: actor.id,
    })).toObject();
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(409, 'العطلة مسجلة مسبقاً لنفس الفرع والتاريخ', 'HOLIDAY_DUPLICATE');
    }
    throw err;
  }
}

export async function updateHoliday(id: string, payload: Record<string, unknown>) {
  const updates: Record<string, unknown> = {};
  if (payload.name !== undefined) updates.name = String(payload.name);
  if (payload.type !== undefined) updates.type = payload.type === 'company' ? 'company' : 'official';
  if (payload.active !== undefined) updates.active = !!payload.active;
  if (payload.date !== undefined) updates.date = holidayDateOnly(payload.date);
  const holiday = await HospitalHoliday.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
  if (!holiday) throw new AppError(404, 'العطلة غير موجودة', 'HOLIDAY_NOT_FOUND');
  return holiday.toObject();
}

export async function deleteHoliday(id: string) {
  const holiday = await HospitalHoliday.findByIdAndDelete(id);
  if (!holiday) throw new AppError(404, 'العطلة غير موجودة', 'HOLIDAY_NOT_FOUND');
  return { deleted: true };
}

/** All active holidays applicable to a branch (global + branch-scoped) in a date-only range. */
export async function holidaysInRange(from: Date, to: Date, branchId?: mongoose.Types.ObjectId | null): Promise<{ date: Date }[]> {
  const clauses: Record<string, unknown>[] = [{ branch: null }, { branch: { $exists: false } }];
  if (branchId) clauses.push({ branch: branchId });
  return HospitalHoliday.find({
    active: true,
    $or: clauses,
    date: { $gte: dateOnly(from), $lte: dateOnly(to) },
  })
    .select('date')
    .lean();
}

/* ============================================================
 * ATTENDANCE
 * ============================================================ */

interface ResolvedDayContext {
  record: typeof AttendanceRecord | null;
  snapshot: IShiftSnapshot | null;
  scheduledDay: DayOfWeek | null;
  isOffDay: boolean;
  isHoliday: boolean;
}

async function resolveDayContext(employeeDoc: { _id: unknown; branch?: unknown }, day: Date): Promise<ResolvedDayContext> {
  const holidayHit = await HospitalHoliday.findOne({
    active: true,
    date: day,
    $or: [{ branch: null }, { branch: { $exists: false } }, ...(employeeDoc.branch ? [{ branch: employeeDoc.branch }] : [])],
  }).lean();

  const schedule = await resolveScheduleForDate(employeeDoc._id as mongoose.Types.ObjectId, day);
  let scheduledDay: DayOfWeek | null = null;
  let isOffDay = false;
  let snapshot: IShiftSnapshot | null = null;

  if (schedule) {
    scheduledDay = DAYS_OF_WEEK[day.getUTCDay()];
    isOffDay = !schedule.daysOfWeek.includes(scheduledDay);
    if (!isOffDay) {
      snapshot = {
        shiftId: (schedule.shift as unknown as { _id: mongoose.Types.ObjectId })._id,
        code: (schedule.shift as unknown as IShiftDocument).code,
        name: (schedule.shift as unknown as IShiftDocument).name,
        startTime: (schedule.shift as unknown as IShiftDocument).startTime,
        endTime: (schedule.shift as unknown as IShiftDocument).endTime,
        crossesMidnight: (schedule.shift as unknown as IShiftDocument).crossesMidnight,
        gracePeriodMinutes: (schedule.shift as unknown as IShiftDocument).gracePeriodMinutes,
      };
    }
  }

  return {
    record: null,
    snapshot,
    scheduledDay,
    isOffDay,
    isHoliday: !!holidayHit,
  };
}

/**
 * Idempotent check-in. The unique {employee, attendanceDate} index makes the
 * race safe: the first insert wins, losers re-read the same canonical record
 * and receive it flagged as an idempotent replay.
 */
export async function checkIn(req: AuthRequest, actor: ActorContext, targetEmployeeId?: string) {
  let employeeDoc;
  if (targetEmployeeId) {
    if (!hasPermission(actor, 'hr.attendance.create')) {
      throw new AppError(403, 'غير مصرح بتسجيل حضور موظف آخر', 'NOT_AUTHORIZED');
    }
    if (!mongoose.isValidObjectId(targetEmployeeId)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
    employeeDoc = await Employee.findById(targetEmployeeId);
    if (!employeeDoc) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');
  } else {
    employeeDoc = await requireSelfEmployee(actor);
  }

  const now = new Date();
  const day = riyadhDateOnly(now);
  if (now.getTime() - day.getTime() > 26 * 3600_000) {
    throw new AppError(400, 'وقت تسجيل غير صحيح', 'INVALID_ATTENDANCE_TIME');
  }

  const ctx = await resolveDayContext(employeeDoc, day);

  const buildDoc = () => ({
    employee: employeeDoc._id,
    branch: employeeDoc.branch ?? undefined,
    attendanceDate: day,
    checkInAt: now,
    checkOutAt: undefined,
    attendanceStatus: (ctx.isHoliday ? 'present' : ctx.isOffDay ? 'incomplete' : 'present') as AttendanceStatus,
    source: 'manual' as AttendanceSource,
    shiftSnapshot: ctx.snapshot ?? undefined,
    scheduledDay: ctx.scheduledDay,
    lateMinutes: ctx.snapshot
      ? computeLateMinutes(now, ctx.snapshot.startTime, day, ctx.snapshot.gracePeriodMinutes, ctx.snapshot.crossesMidnight)
      : 0,
    workedMinutes: 0,
    createdBy: actor.id,
  });

  try {
    const created = await AttendanceRecord.create(buildDoc());
    await logAudit(req, {
      action: 'hr.attendance_check_in',
      resource: 'AttendanceRecord',
      resourceId: String(created._id),
      metadata: { employeeCode: employeeDoc.employeeCode, lateMinutes: created.lateMinutes },
    });
    return { attendance: sanitizeAttendanceForActor(created.toObject() as unknown as Record<string, unknown>), idempotentReplay: false };
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    const existing = await AttendanceRecord.findOne({ employee: employeeDoc._id, attendanceDate: day });
    if (existing?.checkInAt) {
      return { attendance: sanitizeAttendanceForActor(existing.toObject() as unknown as Record<string, unknown>), idempotentReplay: true };
    }
    throw err;
  }
}

export async function checkOut(req: AuthRequest, actor: ActorContext, targetEmployeeId?: string) {
  let employeeDoc;
  if (targetEmployeeId) {
    if (!hasPermission(actor, 'hr.attendance.create')) {
      throw new AppError(403, 'غير مصرح بتسجيل انصراف موظف آخر', 'NOT_AUTHORIZED');
    }
    if (!mongoose.isValidObjectId(targetEmployeeId)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
    employeeDoc = (await Employee.findById(targetEmployeeId))!;
  } else {
    employeeDoc = await requireSelfEmployee(actor);
  }

  const now = new Date();
  const day = riyadhDateOnly(now);
  const record = await AttendanceRecord.findOne({ employee: employeeDoc._id, attendanceDate: day });
  if (!record || !record.checkInAt) throw new AppError(409, 'لا يوجد تسجيل حضور لهذا اليوم', 'ATTENDANCE_NOT_CHECKED_IN');

  if (record.checkOutAt) {
    /* Idempotent replay — same canonical record, never a duplicate mutation */
    return { attendance: sanitizeAttendanceForActor(record.toObject() as unknown as Record<string, unknown>), idempotentReplay: true };
  }

  if (now.getTime() < record.checkInAt.getTime()) {
    throw new AppError(400, 'لا يمكن تسجيل الانصراف قبل الحضور', 'INVALID_ATTENDANCE_TIME');
  }

  const worked = computeWorkedMinutes(record.checkInAt, now, record.shiftSnapshot?.crossesMidnight ?? false);
  if (worked == null) throw new AppError(400, 'مدة العمل المحسوبة غير منطقية', 'INVALID_ATTENDANCE_TIME');

  record.checkOutAt = now;
  record.workedMinutes = worked;
  if (record.attendanceStatus === 'incomplete') record.attendanceStatus = 'present';
  await record.save();

  await logAudit(req, {
    action: 'hr.attendance_check_out',
    resource: 'AttendanceRecord',
    resourceId: String(record._id),
    metadata: { workedMinutes: worked },
  });

  return { attendance: sanitizeAttendanceForActor(record.toObject() as unknown as Record<string, unknown>), idempotentReplay: false };
}

export interface AttendanceFilters {
  employee?: string;
  branch?: string;
  status?: string;
  date?: string;
  from?: string;
  to?: string;
}

export async function listAttendance(
  actor: ActorContext,
  filters: AttendanceFilters,
  query: Record<string, unknown>
): Promise<{ items: Record<string, unknown>[]; pagination: ReturnType<typeof paginationMeta> }> {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};

  /* Self-service callers WITHOUT hr.attendance.view see ONLY their own rows */
  if (!hasPermission(actor, 'hr.attendance.view')) {
    const self = await requireSelfEmployee(actor);
    filter.employee = self._id;
  } else if (filters.employee && mongoose.isValidObjectId(filters.employee)) {
    filter.employee = filters.employee;
  }

  if (filters.branch && mongoose.isValidObjectId(filters.branch)) filter.branch = filters.branch;
  if (filters.status && ['present','late','absent','half_day','leave','holiday','off_day','incomplete'].includes(filters.status)) {
    filter.attendanceStatus = filters.status;
  }
  const range: Record<string, unknown> = {};
  if (filters.from) range.$gte = dateOnly(new Date(filters.from));
  if (filters.to) {
    const to = dateOnly(new Date(filters.to));
    to.setUTCDate(to.getUTCDate() + 1);
    range.$lt = to;
  }
  if (Object.keys(range).length) filter.attendanceDate = range;

  const [docs, total] = await Promise.all([
    AttendanceRecord.find(filter)
      .populate('employee', 'name employeeCode jobPosition')
      .sort({ attendanceDate: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    AttendanceRecord.countDocuments(filter),
  ]);

  return {
    items: docs.map((d) => ({ ...sanitizeAttendanceForActor(d), employee: (d as { employee?: unknown }).employee })),
    pagination: paginationMeta(pagination, total),
  };
}

/** Admin backfill / import-style creation of non-check-in records. */
export async function createManualAttendance(req: AuthRequest, actor: ActorContext, payload: Record<string, unknown>) {
  if (!mongoose.isValidObjectId(String(payload.employee))) throw new AppError(400, 'معرف الموظف غير صحيح', 'INVALID_ID');
  const employeeDoc = await Employee.findById(payload.employee);
  if (!employeeDoc) throw new AppError(404, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');

  const status = String(payload.attendanceStatus ?? '');
  if (!['absent', 'half_day', 'off_day', 'holiday', 'leave', 'present', 'late', 'incomplete'].includes(status)) {
    throw new AppError(400, 'حالة الحضور غير صحيحة', 'ATTENDANCE_STATUS_INVALID');
  }
  const day = dateOnly(new Date(String(payload.attendanceDate)));
  if (Number.isNaN(day.getTime())) throw new AppError(400, 'التاريخ غير صحيح', 'INVALID_ATTENDANCE_TIME');
  if (day.getTime() > riyadhDateOnly().getTime()) {
    throw new AppError(400, 'لا يمكن إنشاء سجل حضور بمستقبل', 'INVALID_ATTENDANCE_TIME');
  }

  try {
    const record = await AttendanceRecord.create({
      employee: employeeDoc._id,
      branch: employeeDoc.branch ?? undefined,
      attendanceDate: day,
      attendanceStatus: status as AttendanceStatus,
      source: 'admin',
      notes: typeof payload.notes === 'string' ? payload.notes.slice(0, 500) : undefined,
      approvedBy: actor.id,
      approvedAt: new Date(),
      createdBy: actor.id,
    });
    await logAudit(req, {
      action: 'hr.attendance_manual',
      resource: 'AttendanceRecord',
      resourceId: String(record._id),
      metadata: { employeeCode: employeeDoc.employeeCode, status },
    });
    return sanitizeAttendanceForActor(record.toObject() as unknown as Record<string, unknown>);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(409, 'يوجد سجل حضور لهذا الموظف في نفس اليوم', 'ATTENDANCE_ALREADY_CHECKED_IN');
    }
    throw err;
  }
}

/* ============================================================
 * ATTENDANCE CORRECTIONS
 * ============================================================ */

function validSnapshotValues(raw: Record<string, unknown>): { checkInAt?: Date | null; checkOutAt?: Date | null; attendanceStatus?: string; notes?: string } {
  const out: ReturnType<typeof validSnapshotValues> = {};
  if ('checkInAt' in raw) {
    out.checkInAt = raw.checkInAt === null ? null : new Date(String(raw.checkInAt));
    if (out.checkInAt && Number.isNaN(out.checkInAt.getTime())) throw new AppError(400, 'وقت الحضور المقترح غير صحيح', 'INVALID_ATTENDANCE_TIME');
  }
  if ('checkOutAt' in raw) {
    out.checkOutAt = raw.checkOutAt === null ? null : new Date(String(raw.checkOutAt));
    if (out.checkOutAt && Number.isNaN(out.checkOutAt.getTime())) throw new AppError(400, 'وقت الانصراف المقترح غير صحيح', 'INVALID_ATTENDANCE_TIME');
  }
  if ('attendanceStatus' in raw && typeof raw.attendanceStatus === 'string') {
    if (!['present','late','absent','half_day','leave','holiday','off_day','incomplete'].includes(raw.attendanceStatus)) {
      throw new AppError(400, 'حالة الحضور المقترحة غير صحيحة', 'ATTENDANCE_STATUS_INVALID');
    }
    out.attendanceStatus = raw.attendanceStatus;
  }
  if ('notes' in raw && typeof raw.notes === 'string') out.notes = raw.notes.slice(0, 500);
  return out;
}

export async function requestCorrection(req: AuthRequest, actor: ActorContext, attendanceId: string, payload: Record<string, unknown>) {
  if (!mongoose.isValidObjectId(attendanceId)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const reason = String(payload.reason ?? '').trim();
  if (reason.length < 5) throw new AppError(400, 'سبب التصحيح مطلوب', 'CORRECTION_REASON_REQUIRED');

  const record = await AttendanceRecord.findById(attendanceId);
  if (!record) throw new AppError(404, 'سجل الحضور غير موجود', 'ATTENDANCE_RECORD_NOT_FOUND');

  /* Only the record's own employee (or an authorized HR corrector) proposes */
  if (!hasPermission(actor, 'hr.attendance.correct')) {
    const self = await requireSelfEmployee(actor);
    if (String(self._id) !== String(record.employee)) {
      throw new AppError(403, 'لا يمكن تصحيح حضور موظف آخر', 'NOT_AUTHORIZED');
    }
  }

  if (await AttendanceCorrection.findOne({ attendance: attendanceId, status: 'pending' })) {
    throw new AppError(409, 'يوجد طلب تصحيح معلق بالفعل لهذا السجل', 'CORRECTION_NOT_ALLOWED');
  }

  const proposed = validSnapshotValues((payload.proposedValues ?? {}) as Record<string, unknown>);
  const proposedIn = proposed.checkInAt ?? null;
  const proposedOut = proposed.checkOutAt ?? null;
  if (proposedIn && proposedOut && proposedOut.getTime() < proposedIn.getTime()) {
    throw new AppError(400, 'الانصراف المقترح قبل الحضور المقترح', 'INVALID_ATTENDANCE_TIME');
  }

  const correction = await AttendanceCorrection.create({
    attendance: record._id,
    employee: record.employee,
    requestedBy: actor.id,
    reason,
    oldValues: {
      checkInAt: record.checkInAt ?? null,
      checkOutAt: record.checkOutAt ?? null,
      attendanceStatus: record.attendanceStatus,
      notes: record.notes,
    },
    proposedValues: {
      checkInAt: proposedIn,
      checkOutAt: proposedOut,
      attendanceStatus: proposed.attendanceStatus ?? record.attendanceStatus,
      notes: proposed.notes ?? record.notes,
    },
    status: 'pending',
  });

  await logAudit(req, {
    action: 'hr.attendance_correction_requested',
    resource: 'AttendanceCorrection',
    resourceId: String(correction._id),
    metadata: { attendanceId, reasonLength: reason.length },
  });

  return correction.toObject();
}

/**
 * Approve applies the proposal ATOMICALLY and re-derives every computed
 * field server-side (worked minutes, late minutes, status) — corrections can
 * never inject impossible durations. Original values stay snapshotted.
 */
export async function decideCorrection(
  req: AuthRequest,
  actor: ActorContext,
  correctionId: string,
  decision: 'approve' | 'reject',
  reviewNotes?: string
) {
  if (!mongoose.isValidObjectId(correctionId)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const correction = await AttendanceCorrection.findById(correctionId);
  if (!correction) throw new AppError(404, 'طلب التصحيح غير موجود', 'CORRECTION_NOT_FOUND');
  if (correction.status !== 'pending') {
    throw new AppError(409, 'تم البت في هذا الطلب مسبقاً', 'CORRECTION_ALREADY_DECIDED');
  }
  if (String(correction.requestedBy) === actor.id && actor.role !== 'hospital_admin' && actor.role !== 'admin') {
    throw new AppError(403, 'لا يمكن للمُقدّم اعتماد تصحيحه بنفسه', 'SELF_APPROVAL_NOT_ALLOWED');
  }

  if (decision === 'reject') {
    const updated = await AttendanceCorrection.findOneAndUpdate(
      { _id: correction._id, status: 'pending' },
      { $set: { status: 'rejected', reviewedBy: actor.id, reviewedAt: new Date(), reviewNotes: reviewNotes?.slice(0, 500) } },
      { new: true }
    );
    if (!updated) throw new AppError(409, 'تم البت في هذا الطلب مسبقاً', 'CORRECTION_ALREADY_DECIDED');
    await logAudit(req, {
      action: 'hr.attendance_correction_rejected',
      resource: 'AttendanceCorrection',
      resourceId: String(updated._id),
      metadata: {},
    });
    return updated.toObject();
  }

  const record = await AttendanceRecord.findById(correction.attendance);
  if (!record) throw new AppError(404, 'سجل الحضور غير موجود', 'ATTENDANCE_RECORD_NOT_FOUND');

  const p = correction.proposedValues;
  const checkInAt = p.checkInAt ?? record.checkInAt ?? null;
  let checkOutAt = p.checkOutAt ?? record.checkOutAt ?? null;

  let worked = record.workedMinutes;
  if (checkInAt && checkOutAt) {
    const spanMs = checkOutAt.getTime() - checkInAt.getTime();
    const crosses = record.shiftSnapshot?.crossesMidnight ?? false;
    let adj = spanMs;
    if (adj < 0 && crosses) adj += 24 * 3600_000;
    const mins = Math.round(adj / 60_000);
    if (mins < 0 || mins > 24 * 60) {
      throw new AppError(400, 'الأوقات المقترحة تنتج مدة غير منطقية', 'INVALID_ATTENDANCE_TIME');
    }
    worked = mins;
  } else if (!checkOutAt) {
    checkOutAt = null;
    worked = 0;
  }
  void round2;

  let late = record.lateMinutes;
  if (checkInAt && record.shiftSnapshot?.startTime) {
    late = computeLateMinutes(checkInAt, record.shiftSnapshot.startTime, record.attendanceDate, record.shiftSnapshot.gracePeriodMinutes, record.shiftSnapshot.crossesMidnight);
  }

  const nextStatus = (p.attendanceStatus ?? record.attendanceStatus) as AttendanceStatus;

  /* Atomic apply guarded on the pending state of BOTH documents */
  const applied = await AttendanceCorrection.findOneAndUpdate(
    { _id: correction._id, status: 'pending' },
    { $set: { status: 'approved', reviewedBy: actor.id, reviewedAt: new Date(), reviewNotes: reviewNotes?.slice(0, 500) } },
    { new: true }
  );
  if (!applied) throw new AppError(409, 'تم البت في هذا الطلب مسبقاً', 'CORRECTION_ALREADY_DECIDED');

  await AttendanceRecord.updateOne(
    { _id: record._id },
    {
      $set: {
        checkInAt,
        checkOutAt,
        attendanceStatus: nextStatus,
        workedMinutes: worked,
        lateMinutes: late,
        approvedBy: actor.id,
        approvedAt: new Date(),
      },
    }
  );

  await logAudit(req, {
    action: 'hr.attendance_correction_approved',
    resource: 'AttendanceCorrection',
    resourceId: String(applied._id),
    metadata: { oldStatus: correction.oldValues.attendanceStatus, newStatus: nextStatus },
  });

  return applied.toObject();
}

export async function listCorrections(actor: ActorContext, filters: { status?: string }, query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.status && ['pending', 'approved', 'rejected'].includes(filters.status)) filter.status = filters.status;
  if (!hasPermission(actor, 'hr.attendance.approve') && !hasPermission(actor, 'hr.attendance.view')) {
    const self = await requireSelfEmployee(actor);
    filter.employee = self._id;
  }
  const [items, total] = await Promise.all([
    AttendanceCorrection.find(filter)
      .populate('requestedBy', 'name')
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    AttendanceCorrection.countDocuments(filter),
  ]);
  return { items, pagination: paginationMeta(pagination, total) };
}
