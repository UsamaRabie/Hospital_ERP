/* ============================================================
 * payrollMath — PURE business logic. No DB, no HTTP, no side
 * effects, no Date.now(). Fully deterministic and unit-tested.
 *
 * Money convention follows the billing domain: round2 numbers,
 * never naive float accumulation. Rules are CONFIGURABLE inputs;
 * nothing about labor law is hardcoded (spec §15).
 * ============================================================ */

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/* ---------------- Salary snapshot shape ---------------- */

export interface SalarySnapshotInput {
  baseSalary: number;
  housingAllowance?: number;
  transportAllowance?: number;
  otherAllowances?: { code: string; label: string; amount: number }[];
  fixedDeductions?: { code: string; label: string; amount: number }[];
}

export interface AttendanceSummaryInput {
  presentDays: number;
  lateDays: number;
  absentDays: number;
  halfDays: number;
  offAndHolidayDays: number;
  workedMinutes: number;
}

export interface LeaveSummaryInput {
  paidLeaveDays: number;
  unpaidLeaveDays: number;
}

export interface PayrollRules {
  /* Proportional deduction divisor for absence/unpaid-leave computations.
     Caller derives it from the period + schedules; default 30 calendar days. */
  expectedWorkingDays?: number;
  /* Deduct unpaid absences proportionally from base salary (default ON). */
  absenceDeductionEnabled?: boolean;
  /* Deduct UNPAID approved leave proportionally from base salary (default ON). */
  unpaidLeaveDeductionEnabled?: boolean;
  /* Fixed deduction per late arrival occurrence; null/undefined disables. */
  lateDeductionPerOccurrence?: number | null;
}

export interface PayrollComputation {
  grossSalary: number;
  allowanceTotal: number;
  fixedDeductionTotal: number;
  absenceDeduction: number;
  unpaidLeaveDeduction: number;
  lateDeduction: number;
  totalDeductions: number;
  netSalary: number;
}

const sumLines = (lines: { amount: number }[] | undefined): number =>
  round2((lines ?? []).reduce((acc, l) => acc + Math.max(Number(l.amount) || 0, 0), 0));

/**
 * Deterministic payroll computation for ONE employee over ONE period.
 * Net is floored at zero — a payslip can never demand money back through
 * payroll; genuine recoveries belong in the finance domain as expenses.
 */
export function computePayroll(
  salary: SalarySnapshotInput,
  attendance: AttendanceSummaryInput,
  leave: LeaveSummaryInput,
  rules: PayrollRules = {}
): PayrollComputation {
  const base = Math.max(round2(salary.baseSalary || 0), 0);
  const housing = Math.max(round2(salary.housingAllowance || 0), 0);
  const transport = Math.max(round2(salary.transportAllowance || 0), 0);
  const otherTotal = sumLines(salary.otherAllowances);
  const fixedTotal = sumLines(salary.fixedDeductions);

  const grossSalary = round2(base + housing + transport + otherTotal);

  const expectedDays =
    rules.expectedWorkingDays !== undefined && Number.isFinite(rules.expectedWorkingDays) && rules.expectedWorkingDays > 0
      ? rules.expectedWorkingDays
      : 30;

  let absenceDeduction = 0;
  if ((rules.absenceDeductionEnabled ?? true)) {
    const absentEquivalent = (attendance.absentDays || 0) + 0.5 * (attendance.halfDays || 0);
    if (absentEquivalent > 0) {
      absenceDeduction = round2(base * (absentEquivalent / expectedDays));
    }
  }

  let unpaidLeaveDeduction = 0;
  if ((rules.unpaidLeaveDeductionEnabled ?? true) && (leave.unpaidLeaveDays || 0) > 0) {
    unpaidLeaveDeduction = round2(base * ((leave.unpaidLeaveDays || 0) / expectedDays));
  }

  let lateDeduction = 0;
  if (rules.lateDeductionPerOccurrence != null && rules.lateDeductionPerOccurrence > 0) {
    lateDeduction = round2((attendance.lateDays || 0) * rules.lateDeductionPerOccurrence);
  }

  const totalDeductions = round2(fixedTotal + absenceDeduction + unpaidLeaveDeduction + lateDeduction);
  const netSalary = Math.max(round2(grossSalary - totalDeductions), 0);

  return {
    grossSalary,
    allowanceTotal: round2(housing + transport + otherTotal),
    fixedDeductionTotal: fixedTotal,
    absenceDeduction,
    unpaidLeaveDeduction,
    lateDeduction,
    totalDeductions,
    netSalary,
  };
}

/* ============================================================
 * Leave-day counting — pure date math on UTC date-only values.
 *
 * Charged days = inclusive calendar days MINUS official holidays MINUS the
 * employee's scheduled off-days. All inputs are plain data so the function
 * is trivially testable.
 * ============================================================ */

export interface CountLeaveDaysInput {
  startDate: Date;
  endDate: Date;
  /** ISO yyyy-mm-dd strings of holidays applicable to this employee */
  holidayIsoDates: Set<string>;
  /** working days as 0..6 (0=sunday); days NOT in this set are off-days */
  workingDaysOfWeek?: Set<number>;
  /** hard cap to reject absurd ranges before iterating */
  maxCalendarDays?: number;
}

export interface LeaveDayBreakdown {
  calendarDays: number;
  holidaysExcluded: number;
  offDaysExcluded: number;
  chargedDays: number;
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function countLeaveDays(input: CountLeaveDaysInput): LeaveDayBreakdown {
  const start = new Date(Date.UTC(input.startDate.getUTCFullYear(), input.startDate.getUTCMonth(), input.startDate.getUTCDate()));
  const end = new Date(Date.UTC(input.endDate.getUTCFullYear(), input.endDate.getUTCMonth(), input.endDate.getUTCDate()));
  if (end.getTime() < start.getTime()) {
    return { calendarDays: 0, holidaysExcluded: 0, offDaysExcluded: 0, chargedDays: 0 };
  }

  const cap = input.maxCalendarDays ?? 366;
  const calendarDays = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (calendarDays > cap) {
    throw new RangeError(`LEAVE_RANGE_TOO_LONG:${calendarDays}`);
  }

  let holidaysExcluded = 0;
  let offDaysExcluded = 0;
  let chargedDays = 0;

  const working = input.workingDaysOfWeek;
  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime()) {
    const iso = isoDate(cursor);
    if (input.holidayIsoDates.has(iso)) {
      holidaysExcluded += 1;
    } else if (working && !working.has(cursor.getUTCDay())) {
      offDaysExcluded += 1;
    } else {
      chargedDays += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return { calendarDays, holidaysExcluded, offDaysExcluded, chargedDays };
}

/* ============================================================
 * Attendance duration — server-side only truth.
 * ============================================================ */

/** Minutes between check-in and check-out handling overnight shifts.
 *  Returns null for impossible input (negative span on non-midnight-crossing
 *  shifts, spans exceeding 24h, non-finite dates). */
export function computeWorkedMinutes(
  checkInAt: Date,
  checkOutAt: Date,
  crossesMidnight: boolean
): number | null {
  if (!(checkInAt instanceof Date) || !(checkOutAt instanceof Date)) return null;
  if (!Number.isFinite(checkInAt.getTime()) || !Number.isFinite(checkOutAt.getTime())) return null;

  let diffMs = checkOutAt.getTime() - checkInAt.getTime();
  if (diffMs < 0) {
    if (!crossesMidnight) return null;
    diffMs += 24 * 3600_000; // shift legitimately spans midnight
  }
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 0 || minutes > 24 * 60) return null; // >24h is impossible
  return minutes;
}

/** Late minutes vs scheduled start honoring grace period. */
export function computeLateMinutes(
  checkInAt: Date,
  scheduledStartTime: string /* HH:mm */,
  attendanceDate: Date,
  gracePeriodMinutes: number,
  crossesMidnight: boolean
): number {
  const [hh, mm] = scheduledStartTime.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return 0;
  const scheduled = new Date(
    Date.UTC(
      attendanceDate.getUTCFullYear(),
      attendanceDate.getUTCMonth(),
      attendanceDate.getUTCDate(),
      hh,
      mm,
      0,
      0
    )
  );
  if (crossesMidnight && checkInAt.getTime() < scheduled.getTime()) {
    // check-in after midnight belongs to the previous day's shift start
    scheduled.setUTCDate(scheduled.getUTCDate() - 1);
  }
  const lateMs = checkInAt.getTime() - scheduled.getTime();
  const graceMs = Math.max(gracePeriodMinutes, 0) * 60_000;
  if (lateMs <= graceMs) return 0;
  return Math.round((lateMs - graceMs) / 60_000);
}

/* ============================================================
 * Contract range overlap — undefined end = open-ended (+∞).
 * ============================================================ */
export function contractRangesOverlap(
  aStart: Date,
  aEnd: Date | undefined,
  bStart: Date,
  bEnd: Date | undefined
): boolean {
  const aEndT = aEnd ? aEnd.getTime() : Number.POSITIVE_INFINITY;
  const bEndT = bEnd ? bEnd.getTime() : Number.POSITIVE_INFINITY;
  return aStart.getTime() <= bEndT && bStart.getTime() <= aEndT;
}
