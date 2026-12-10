import Appointment from '../models/Appointment';
import Doctor from '../models/Doctor';
import DoctorSchedule from '../models/DoctorSchedule';
import ScheduleException from '../models/ScheduleException';
import HospitalSettings from '../models/HospitalSettings';
import { SLOT_BLOCKING_STATUS_FILTER } from '../types';

export interface Slot {
  startTime: string;
  endTime: string;
  available: boolean;
  conflictReason?: 'booked' | 'break' | 'past' | 'lead_time';
}

export interface DayAvailability {
  date: string; // yyyy-mm-dd
  dayName: string;
  isWorkingDay: boolean;
  reason?: 'leave' | 'vacation' | 'disabled' | 'not_working_day' | 'hospital_closed';
  slots: Slot[];
}

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function timeOf(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Normalize a date to local midnight */
export function normalizeDate(date: Date | string): Date {
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function toDateOnlyString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface WorkingPeriods {
  periods: { start: number; end: number }[];
  breaks: { start: number; end: number }[];
}

/**
 * Resolve the effective working periods for a doctor on a specific date.
 * SINGLE SOURCE OF TRUTH: DoctorSchedule (+ ScheduleException for
 * leave/vacation/temp changes) + hospital-level working days.
 */
async function resolveWorkingPeriods(
  doctorId: string,
  date: Date,
  _slotDuration: number
): Promise<{ working: boolean; periods: WorkingPeriods; reason?: string }> {
  const doctor = await Doctor.findById(doctorId).lean();
  if (!doctor) return { working: false, periods: { periods: [], breaks: [] }, reason: 'doctor_not_found' };

  if ((doctor as any).employmentStatus && ['terminated', 'suspended'].includes((doctor as any).employmentStatus)) {
    return { working: false, periods: { periods: [], breaks: [] }, reason: 'doctor_inactive' };
  }

  const dayName = DAY_NAMES[date.getDay()];
  let template: WorkingPeriods = { periods: [], breaks: [] };

  const schedule = await DoctorSchedule.findOne({ doctor: doctorId }).lean();
  if (schedule?.isActive) {
    const day = schedule.days.find((d: any) => d.day === dayName);
    if (day?.isWorking) {
      template.periods = day.periods.map((p: any) => ({ start: minutesOf(p.start), end: minutesOf(p.end) }));
      template.breaks = (day.breaks || []).map((b: any) => ({ start: minutesOf(b.start), end: minutesOf(b.end) }));
    }
  }

  if (template.periods.length === 0) {
    return { working: false, periods: template, reason: 'not_working_day' };
  }

  // Exceptions for this exact date
  const exception = await ScheduleException.findOne({
    doctor: doctorId,
    startDate: { $lte: normalizeDate(date) },
    endDate: { $gte: normalizeDate(date) },
  })
    .sort({ updatedAt: -1 })
    .lean();

  if (exception) {
    if (exception.type === 'leave' || exception.type === 'vacation') {
      return { working: false, periods: template, reason: exception.type };
    }
    if (exception.type === 'disabled_date') {
      return { working: false, periods: template, reason: 'disabled' };
    }
    if (exception.type === 'temp_schedule' && exception.isAllDay !== false && exception.periods?.length) {
      template = {
        periods: exception.periods.map((p) => ({ start: minutesOf(p.start), end: minutesOf(p.end) })),
        breaks: [],
      };
    }
  }

  return { working: true, periods: template };
}

/**
 * Public availability computation for one doctor/day.
 * Deterministic and side-effect free.
 */
export async function getDayAvailability(doctorId: string, dateInput: Date | string): Promise<DayAvailability> {
  const date = normalizeDate(dateInput);
  const settings = await HospitalSettings.getSingleton().catch(() => null);

  // Hospital-level closure check
  const dayName = DAY_NAMES[date.getDay()];
  const hospitalDay: any = settings?.workingHours?.find((w: any) => w.day === dayName);
  const hospitalClosed = hospitalDay ? !hospitalDay.isWorking : false;

  const schedule = await DoctorSchedule.findOne({ doctor: doctorId }).select('slotDuration isActive').lean();
  const doctorDoc = await Doctor.findById(doctorId).select('slotDuration slotDurationLegacy').lean();
  const slotDuration =
    schedule?.slotDuration ||
    (doctorDoc as any)?.slotDuration ||
    settings?.defaultSlotDuration ||
    30;

  const { working, periods, reason } = await resolveWorkingPeriods(doctorId, date, slotDuration);

  const availability: DayAvailability = {
    date: toDateOnlyString(date),
    dayName,
    isWorkingDay: working && !hospitalClosed,
    slots: [],
  };
  if (!working) availability.reason = (reason as any) || 'not_working_day';
  else if (hospitalClosed) availability.reason = 'hospital_closed';
  if (!availability.isWorkingDay) return availability;

  // Existing active bookings for that day
  const bookings = await Appointment.find({
    doctor: doctorId,
    date,
    status: SLOT_BLOCKING_STATUS_FILTER,
  })
    .select('startTime endTime status')
    .lean();

  const now = new Date();
  const isToday = toDateOnlyString(now) === availability.date;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const leadTime = settings?.bookingLeadTimeMinutes ?? 60;

  const slots: Slot[] = [];
  for (const period of periods.periods) {
    for (let m = period.start; m + slotDuration <= period.end; m += slotDuration) {
      const startTime = timeOf(m);
      const endTime = timeOf(m + slotDuration);
      const inBreak = periods.breaks.some((b) => m < b.end && m + slotDuration > b.start);

      if (inBreak) {
        slots.push({ startTime, endTime, available: false, conflictReason: 'break' });
        continue;
      }

      const booked = bookings.find(
        (b: any) => minutesOf(b.startTime) < m + slotDuration && minutesOf(b.endTime) > m
      );
      if (booked) {
        slots.push({ startTime, endTime, available: false, conflictReason: 'booked' });
        continue;
      }

      if (isToday && m <= nowMinutes) {
        slots.push({ startTime, endTime, available: false, conflictReason: 'past' });
        continue;
      }
      if (isToday && m - nowMinutes < leadTime) {
        slots.push({ startTime, endTime, available: false, conflictReason: 'lead_time' });
        continue;
      }
      if (!isToday && date.getTime() < normalizeDate(now).getTime()) {
        slots.push({ startTime, endTime, available: false, conflictReason: 'past' });
        continue;
      }

      slots.push({ startTime, endTime, available: true });
    }
  }

  availability.slots = slots;
  return availability;
}

/** Availability across a date range (calendar view) */
export async function getRangeAvailability(
  doctorId: string,
  fromDate: Date,
  days: number
): Promise<DayAvailability[]> {
  const results: DayAvailability[] = [];
  const start = normalizeDate(fromDate);
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    results.push(await getDayAvailability(doctorId, d));
  }
  return results;
}

export class SlotUnavailableError extends Error {
  statusCode = 409;
}

export interface CreateSlotParams {
  doctorId: string;
  patientId: string;
  date: Date | string;
  startTime: string;
  familyMemberId?: string;
  familyMemberName?: string;
  familyMemberRelation?: string;
  reason?: string;
  source: 'online' | 'reception' | 'telegram' | 'system';
  createdBy?: string;
  amount: number;
  department?: string;
  specialty?: string;
  branch?: string;
  autoConfirm?: boolean;
}

/**
 * Atomic appointment creation.
 * Validates the slot against the engine, then relies on the unique partial
 * index {doctor,date,startTime} to guarantee no double booking under
 * concurrency. On E11000 we surface a friendly conflict error.
 */
export async function createAppointmentInSlot(params: CreateSlotParams) {
  const date = normalizeDate(params.date);

  const availability = await getDayAvailability(params.doctorId, date);
  if (!availability.isWorkingDay) {
    throw new SlotUnavailableError('الطبيب غير متاح في هذا اليوم');
  }
  const slot = availability.slots.find((s) => s.startTime === params.startTime);
  if (!slot) {
    throw new SlotUnavailableError('هذا الوقت ليس ضمن أوقات عمل الطبيب');
  }
  if (!slot.available) {
    throw new SlotUnavailableError('هذا الموعد لم يعد متاحاً');
  }

  const [sh, sm] = params.startTime.split(':').map(Number);
  const endMinutes = sh * 60 + sm + (await getEffectiveSlotDuration(params.doctorId));
  const endTime = timeOf(endMinutes);

  try {
    const appointment = await Appointment.create({
      doctor: params.doctorId,
      patient: params.patientId,
      familyMemberId: params.familyMemberId,
      familyMemberName: params.familyMemberName,
      familyMemberRelation: params.familyMemberRelation,
      branch: params.branch,
      department: params.department,
      specialty: params.specialty,
      date,
      startTime: params.startTime,
      endTime,
      reason: params.reason,
      source: params.source,
      createdBy: params.createdBy,
      amount: params.amount,
      status: params.autoConfirm ? 'confirmed' : 'pending',
      queueNumber: 0,
    });

    await recalculateQueueNumbers(params.doctorId, date);
    return appointment;
  } catch (error: any) {
    if (error.code === 11000) {
      throw new SlotUnavailableError('هذا الموعد محجوز مسبقاً. يرجى اختيار موعد آخر');
    }
    throw error;
  }
}

export async function getEffectiveSlotDuration(doctorId: string): Promise<number> {
  const schedule = await DoctorSchedule.findOne({ doctor: doctorId }).select('slotDuration').lean();
  if (schedule?.slotDuration) return schedule.slotDuration;
  const doctor = await Doctor.findById(doctorId).select('slotDuration').lean();
  return (doctor as any)?.slotDuration || 30;
}

/**
 * Recompute queue numbers for a doctor-day (active statuses only),
 * ordered by startTime. Used after create/cancel/check-in changes.
 */
export async function recalculateQueueNumbers(doctorId: string, date: Date): Promise<void> {
  const appointments = await Appointment.find({
    doctor: doctorId,
    date: normalizeDate(date),
    status: { $nin: ['cancelled', 'rejected', 'completed', 'rescheduled'] },
  }).sort({ startTime: 1 });

  for (let i = 0; i < appointments.length; i++) {
    if (appointments[i].queueNumber !== i + 1) {
      appointments[i].queueNumber = i + 1;
      await appointments[i].save();
    }
  }
}
