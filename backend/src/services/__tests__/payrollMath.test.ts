import { describe, it, expect } from 'vitest';
import {
  round2,
  computePayroll,
  countLeaveDays,
  isoDate,
  computeWorkedMinutes,
  computeLateMinutes,
  contractRangesOverlap,
} from '../../utils/payrollMath';

/* Pure-math battery for Phase 8 payroll/attendance/leave logic.
   NO database — everything here is deterministic by design. */

const d = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const ts = (iso: string): Date => new Date(iso);

describe('round2', () => {
  it('rounds half-up to two decimals', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(10.555)).toBe(10.56);
  });

  it('neutral on integers and already-rounded values', () => {
    expect(round2(5)).toBe(5);
    expect(round2(3.14)).toBe(3.14);
  });
});

describe('computePayroll', () => {
  const baseSnapshot = { baseSalary: 9000, housingAllowance: 1500, transportAllowance: 500 };
  const cleanAttendance = { presentDays: 26, lateDays: 0, absentDays: 0, halfDays: 0, offAndHolidayDays: 4, workedMinutes: 12480 };
  const noLeave = { paidLeaveDays: 0, unpaidLeaveDays: 0 };

  it('full attendance pays gross with zero variable deductions', () => {
    const r = computePayroll(baseSnapshot, cleanAttendance, noLeave);
    expect(r.grossSalary).toBe(11000);
    expect(r.absenceDeduction).toBe(0);
    expect(r.unpaidLeaveDeduction).toBe(0);
    expect(r.netSalary).toBe(11000);
  });

  it('fixed deductions subtract from net but never from gross', () => {
    const r = computePayroll(
      { baseSalary: 5000, fixedDeductions: [{ code: 'gosi', label: 'تأمينات', amount: 250 }] },
      cleanAttendance,
      noLeave
    );
    expect(r.grossSalary).toBe(5000);
    expect(r.fixedDeductionTotal).toBe(250);
    expect(r.netSalary).toBe(4750);
  });

  it('absent days deduct proportionally from base only (allowances untouched)', () => {
    const r = computePayroll(baseSnapshot, { ...cleanAttendance, absentDays: 3 }, noLeave, { expectedWorkingDays: 30 });
    expect(r.absenceDeduction).toBeCloseTo(900, 2); // 9000 * 3/30
    expect(r.netSalary).toBe(10100);
  });

  it('half days count as 0.5 absence equivalent', () => {
    const r = computePayroll({ baseSalary: 3000 }, { ...cleanAttendance, halfDays: 2 }, noLeave, { expectedWorkingDays: 30 });
    expect(r.absenceDeduction).toBeCloseTo(100, 2); // 3000 * (2*0.5)/30
  });

  it('unpaid leave deducts; paid leave deducts nothing', () => {
    const paid = computePayroll({ baseSalary: 6000 }, cleanAttendance, { paidLeaveDays: 5, unpaidLeaveDays: 0 });
    const unpaid = computePayroll({ baseSalary: 6000 }, cleanAttendance, { paidLeaveDays: 0, unpaidLeaveDays: 5 });
    expect(paid.netSalary).toBe(6000);
    expect(unpaid.unpaidLeaveDeduction).toBeCloseTo(1000, 2);
  });

  it('late fee multiplies occurrences when configured', () => {
    const r = computePayroll({ baseSalary: 4000 }, { ...cleanAttendance, lateDays: 4 }, noLeave, { lateDeductionPerOccurrence: 25 });
    expect(r.lateDeduction).toBe(100);
  });

  it('net is floored at zero even when deductions exceed gross', () => {
    const r = computePayroll(
      { baseSalary: 100, fixedDeductions: [{ code: 'x', label: 'x', amount: 999 }] },
      { ...cleanAttendance, absentDays: 30 },
      { paidLeaveDays: 0, unpaidLeaveDays: 30 },
      { expectedWorkingDays: 1 }
    );
    expect(r.netSalary).toBe(0);
  });

  it('absence deduction can be disabled by rule', () => {
    const r = computePayroll({ baseSalary: 9000 }, { ...cleanAttendance, absentDays: 5 }, noLeave, { absenceDeductionEnabled: false });
    expect(r.absenceDeduction).toBe(0);
  });

  it('other allowances sum into gross', () => {
    const r = computePayroll(
      { baseSalary: 2000, otherAllowances: [{ code: 'phone', label: 'جوال', amount: 100 }, { code: 'guard', label: 'مناوبة', amount: 50 }] },
      cleanAttendance,
      noLeave
    );
    expect(r.allowanceTotal).toBe(150);
    expect(r.grossSalary).toBe(2150);
  });
});

describe('countLeaveDays', () => {
  it('counts inclusive calendar days', () => {
    const r = countLeaveDays({ startDate: d('2026-03-01'), endDate: d('2026-03-07'), holidayIsoDates: new Set() });
    expect(r.calendarDays).toBe(7);
    expect(r.chargedDays).toBe(7);
  });

  it('excludes official holidays from charged days', () => {
    const r = countLeaveDays({
      startDate: d('2026-01-01'),
      endDate: d('2026-01-07'),
      holidayIsoDates: new Set(['2026-01-01']),
    });
    expect(r.holidaysExcluded).toBe(1);
    expect(r.chargedDays).toBe(6);
  });

  it('excludes scheduled off-days (friday+saturday week)', () => {
    /* 2026-03-02 is a Monday; Mon..Sun range */
    const working = new Set([0, 1, 2, 3, 4]); // sunday..thursday
    const r = countLeaveDays({
      startDate: d('2026-03-02'),
      endDate: d('2026-03-08'),
      holidayIsoDates: new Set(),
      workingDaysOfWeek: working,
    });
    expect(r.offDaysExcluded).toBe(2); // friday 6th + saturday 7th
    expect(r.chargedDays).toBe(5);
  });

  it('holiday beats off-day when both apply to one date', () => {
    const working = new Set([0, 1, 2, 3, 4]);
    const r = countLeaveDays({
      startDate: d('2026-03-06'), // friday
      endDate: d('2026-03-06'),
      holidayIsoDates: new Set([isoDate(d('2026-03-06'))]),
      workingDaysOfWeek: working,
    });
    expect(r.holidaysExcluded).toBe(1);
    expect(r.chargedDays).toBe(0);
  });

  it('throws RangeError beyond the cap instead of looping forever', () => {
    expect(() =>
      countLeaveDays({ startDate: d('2026-01-01'), endDate: d('2027-01-03'), holidayIsoDates: new Set(), maxCalendarDays: 366 })
    ).toThrow(RangeError);
  });

  it('reversed ranges yield zero days without throwing', () => {
    const r = countLeaveDays({ startDate: d('2026-05-10'), endDate: d('2026-05-01'), holidayIsoDates: new Set() });
    expect(r.chargedDays).toBe(0);
  });
});

describe('computeWorkedMinutes', () => {
  it('same-day span rounds to minutes', () => {
    expect(computeWorkedMinutes(ts('2026-03-02T08:00:00Z'), ts('2026-03-02T16:30:00Z'), false)).toBe(510);
  });

  it('overnight shift adds a day when crossing midnight', () => {
    expect(computeWorkedMinutes(ts('2026-03-02T22:00:00Z'), ts('2026-03-03T06:00:00Z'), true)).toBe(480);
  });

  it('negative non-midnight span is invalid (null)', () => {
    expect(computeWorkedMinutes(ts('2026-03-03T09:00:00Z'), ts('2026-03-02T09:00:00Z'), false)).toBeNull();
  });

  it('spans above 24h are impossible (null)', () => {
    expect(computeWorkedMinutes(ts('2026-03-01T08:00:00Z'), ts('2026-03-03T08:01:00Z'), false)).toBeNull();
  });

  it('non-finite dates are rejected', () => {
    expect(computeWorkedMinutes(new Date('nope'), ts('2026-03-02T16:00:00Z'), false)).toBeNull();
  });
});

describe('computeLateMinutes', () => {
  const day = d('2026-03-02');

  it('within grace period counts as zero', () => {
    // scheduled 08:00, grace 15 → arriving 08:10 is fine
    expect(computeLateMinutes(ts('2026-03-02T08:10:00Z'), '08:00', day, 15, false)).toBe(0);
  });

  it('past grace counts minutes beyond grace', () => {
    expect(computeLateMinutes(ts('2026-03-02T08:40:00Z'), '08:00', day, 15, false)).toBe(25);
  });

  it('early arrival is never late', () => {
    expect(computeLateMinutes(ts('2026-03-02T07:30:00Z'), '08:00', day, 0, false)).toBe(0);
  });

  it('midnight-crossing check-in resolves against previous-day start', () => {
    // night shift starts 22:00; employee checks in at 00:30 next day
    const late = computeLateMinutes(ts('2026-03-03T00:30:00Z'), '22:00', day, 15, true);
    expect(late).toBe(135); // 22:00→00:30 = 150min − 15 grace
  });
});

describe('contractRangesOverlap', () => {
  it('detects simple overlap', () => {
    expect(contractRangesOverlap(d('2026-01-01'), d('2026-06-30'), d('2026-06-01'), d('2026-12-31'))).toBe(true);
  });

  it('adjacent ranges do not overlap', () => {
    expect(contractRangesOverlap(d('2026-01-01'), d('2026-06-30'), d('2026-07-01'), d('2026-12-31'))).toBe(false);
  });

  it('open-ended current contract blocks any future start inside infinity', () => {
    expect(contractRangesOverlap(d('2026-01-01'), undefined, d('2030-01-01'), d('2030-12-31'))).toBe(true);
  });

  it('new open-ended contract overlaps an active dated one', () => {
    expect(contractRangesOverlap(d('2029-01-01'), undefined, d('2026-01-01'), d('2026-12-31'))).toBe(false);
  });

  it('contained range overlaps its container', () => {
    expect(contractRangesOverlap(d('2026-01-01'), d('2026-12-31'), d('2026-03-01'), d('2026-03-31'))).toBe(true);
  });
});
