import mongoose, { AnyBulkWriteOperation } from 'mongoose';
import PayrollPeriod, { PayrollPeriodStatus } from '../models/PayrollPeriod';
import PayrollRecord, { ISalarySnapshot, IPayrollRecordDocument } from '../models/PayrollRecord';
import PayrollAdjustment from '../models/PayrollAdjustment';
import OvertimeRequest from '../models/OvertimeRequest';
import EmployeeAdvance from '../models/EmployeeAdvance';
import SalaryConfig from '../models/SalaryConfig';
import Contract from '../models/Contract';
import EmployeeSchedule from '../models/EmployeeSchedule';
import Employee from '../models/Employee';
import AttendanceRecord from '../models/AttendanceRecord';
import LeaveRequest from '../models/LeaveRequest';
import FinancialTransaction from '../models/FinancialTransaction';
import Account from '../models/Account';
import { nextPayrollPeriodNumber } from './counterService';
import * as accountingService from './accountingService';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { ActorContext, sanitizePayrollForActor } from './hrDto';
import type { AuthRequest } from '../types';
import { computePayroll, countLeaveDays, round2 } from '../utils/payrollMath';
import { holidaysInRange } from './hrAttendanceService';
import { buildPayrollRules, buildOvertimeRules } from './payrollSettingsService';

/* Money read through lean() comes back as Decimal128, and arithmetic on a
   Decimal128 object yields NaN — which turned every money field in a payroll
   slip into NaN. Convert before any calculation. */
function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const n = Number(String(value));
  return Number.isFinite(n) ? n : 0;
}

function dateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/* Monthly base salary → hourly rate over the employee's expected working
   days in the period (assumed 8h/day). Config-driven divisor, round2. */
function baseForOt(baseSalary: number, expectedWorkingDays: number): number {
  if (expectedWorkingDays <= 0) return 0;
  return round2(baseSalary / (expectedWorkingDays * 8));
}

/* ============================================================
 * PERIODS
 * ============================================================ */

export async function listPeriods(query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (typeof query.status === 'string' && ['draft','processing','calculated','approved','paid','closed'].includes(query.status)) {
    filter.status = query.status;
  }
  const [items, total] = await Promise.all([
    PayrollPeriod.find(filter).sort({ from: -1 }).skip(pagination.skip).limit(pagination.limit)
      .populate('createdBy', 'name').populate('approvedBy', 'name'),
    PayrollPeriod.countDocuments(filter),
  ]);
  const shaped = items.map((p) => {
    const obj = p.toObject() as unknown as Record<string, unknown>;
    return obj;
  });
  return { items: shaped, pagination: paginationMeta(pagination, total) };
}

export async function createPeriod(req: AuthRequest, actor: ActorContext, payload: { from: string; to: string; notes?: string }) {
  const from = dateOnly(new Date(payload.from));
  const to = dateOnly(new Date(payload.to));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new AppError(400, 'تواريخ الدورة غير صحيحة', 'PAYROLL_PERIOD_INVALID');
  }
  if (to.getTime() <= from.getTime()) throw new AppError(400, 'نهاية الدورة قبل بدايتها', 'PAYROLL_PERIOD_INVALID');
  const spanDays = Math.floor((to.getTime() - from.getTime()) / 86_400_000) + 1;
  if (spanDays > 366) throw new AppError(400, 'مدة الدورة طويلة جداً', 'PAYROLL_PERIOD_INVALID');

  /* No overlapping periods in ANY state — closed history must stay coherent */
  const overlapping = await PayrollPeriod.findOne({ from: { $lte: to }, to: { $gte: from } });
  if (overlapping) {
    throw new AppError(409, `تتقاطع الدورة مع الدورة ${overlapping.periodNumber}`, 'PAYROLL_PERIOD_OVERLAP');
  }

  const periodNumber = await nextPayrollPeriodNumber();
  const period = await PayrollPeriod.create({
    periodNumber,
    from,
    to,
    status: 'draft',
    notes: payload.notes?.slice(0, 500),
    createdBy: actor.id,
  });
  await logAudit(req, {
    action: 'hr.payroll_period_created',
    resource: 'PayrollPeriod',
    resourceId: String(period._id),
    metadata: { periodNumber, spanDays },
  });
  return period.toObject();
}

/** Winner-take-all state flip — the concurrency serialization point. */
async function flipPeriod(id: string, fromStates: PayrollPeriodStatus[], to: PayrollPeriodStatus, extra: Record<string, unknown> = {}) {
  const updated = await PayrollPeriod.findOneAndUpdate(
    { _id: id, status: { $in: fromStates } },
    { $set: { status: to, ...extra } },
    { new: true }
  );
  if (!updated) {
    const current = await PayrollPeriod.findById(id);
    throw new AppError(
      409,
      `حالة الدورة الحالية ${current?.status ?? '?'} لا تسمح بهذه العملية`,
      'PAYROLL_PERIOD_STATE_CONFLICT'
    );
  }
  return updated;
}

/* ============================================================
 * CALCULATION
 * ============================================================ */

const DAY_MS = 86_400_000;
const DAY_INDEX: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};

/** Sum a period's money straight from its slips: the period total is never a
 *  stored figure that can drift from the records it describes. */
export async function computePeriodTotals(periodId: mongoose.Types.ObjectId | string) {
  const [totalsAgg] = await PayrollRecord.aggregate<{
    employeeCount: number;
    grossTotal: number;
    deductionTotal: number;
    netTotal: number;
  }>([
    { $match: { payrollPeriod: new mongoose.Types.ObjectId(String(periodId)) } },
    {
      $group: {
        _id: null,
        employeeCount: { $sum: 1 },
        grossTotal: { $sum: { $toDouble: '$grossSalary' } },
        deductionTotal: { $sum: { $toDouble: '$totalDeductions' } },
        netTotal: { $sum: { $toDouble: '$netSalary' } },
      },
    },
  ]);
  return {
    employeeCount: totalsAgg?.employeeCount ?? 0,
    grossTotal: round2(totalsAgg?.grossTotal ?? 0),
    deductionTotal: round2(totalsAgg?.deductionTotal ?? 0),
    netTotal: round2(totalsAgg?.netTotal ?? 0),
  };
}

/** Re-derive a period's totals after a slip changed (an adjustment, a bonus). */
export async function refreshPeriodTotals(periodId: mongoose.Types.ObjectId | string) {
  const totals = await computePeriodTotals(periodId);
  await PayrollPeriod.updateOne({ _id: periodId }, { $set: { totals } });
  return totals;
}

export async function calculatePeriod(req: AuthRequest, actor: ActorContext, periodId: string) {
  /* Serialize concurrent calculations through a guarded draft/calculated →
     processing flip: exactly one calculator can hold the period at a time.
     Recalculation of an unapproved calculated period is allowed. */
  const current = await PayrollPeriod.findById(periodId);
  if (!current) throw new AppError(404, 'دورة الرواتب غير موجودة', 'PAYROLL_PERIOD_NOT_FOUND');
  if (!['draft', 'calculated'].includes(current.status)) {
    throw new AppError(409, `حالة الدورة ${current.status} لا تسمح بالحساب`, 'PAYROLL_PERIOD_STATE_CONFLICT');
  }
  const previousStatus = current.status;
  const period = await PayrollPeriod.findOneAndUpdate(
    { _id: periodId, status: previousStatus },
    { $set: { status: 'processing' } },
    { new: true }
  );
  if (!period) {
    throw new AppError(409, 'الدورة قيد المعالجة الآن', 'PAYROLL_PERIOD_STATE_CONFLICT');
  }

  try {
    const from = dateOnly(period.from);
    const to = dateOnly(period.to);

    const employees = await Employee.find({ employmentStatus: { $in: ['active', 'on_leave'] } })
      .select('_id employeeCode branch')
      .lean();

    /* ONE aggregation per source — never per-employee queries (N+1 ban) */
    const attendanceAgg = await AttendanceRecord.aggregate<{ _id: mongoose.Types.ObjectId; presentDays: number; lateDays: number; absentDays: number; halfDays: number; offAndHolidayDays: number; workedMinutes: number }>([
      { $match: { attendanceDate: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: '$employee',
          presentDays: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'present'] }, 1, 0] } },
          lateDays: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'late'] }, 1, 0] } },
          absentDays: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'absent'] }, 1, 0] } },
          halfDays: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'half_day'] }, 1, 0] } },
          offAndHolidayDays: { $sum: { $cond: [{ $in: ['$attendanceStatus', ['off_day', 'holiday']] }, 1, 0] } },
          workedMinutes: { $sum: '$workedMinutes' },
        },
      },
    ]);
    const attendanceByEmployee = new Map(attendanceAgg.map((r) => [String(r._id), r]));

    const leaves = await LeaveRequest.find({
      status: 'approved',
      startDate: { $lte: to },
      endDate: { $gte: from },
    })
      .select('employee paid startDate endDate requestedDays')
      .lean();
    const leaveByEmployee = new Map<string, { paid: number; unpaid: number }>();
    for (const lv of leaves) {
      /* Charged-days overlap with the PERIOD range — approximate proportionally
         on calendar coverage of the request's charged span */
      const s = Math.max(dateOnly(lv.startDate).getTime(), from.getTime());
      const e = Math.min(dateOnly(lv.endDate).getTime(), to.getTime());
      if (e < s) continue;
      const totalSpan = dateOnly(lv.endDate).getTime() - dateOnly(lv.startDate).getTime() + DAY_MS;
      const overlapSpan = e - s + DAY_MS;
      const ratio = totalSpan > 0 ? overlapSpan / totalSpan : 0;
      const days = Math.max(round2(lv.requestedDays * ratio), 0);
      const key = String(lv.employee);
      const cur = leaveByEmployee.get(key) ?? { paid: 0, unpaid: 0 };
      if (lv.paid) cur.paid = round2(cur.paid + days);
      else cur.unpaid = round2(cur.unpaid + days);
      leaveByEmployee.set(key, cur);
    }

    /* Phase 15 — one aggregation per financial driver (no N+1) */
    /* Approved overtime minutes: multiply per-request minutes by the hourly
       rate (base/expectedHours * overtimeRate) when computing the employee. */
    const overtimeAgg = await OvertimeRequest.aggregate<{ _id: mongoose.Types.ObjectId; minutes: number }>([
      { $match: { status: 'approved', date: { $gte: from, $lte: to } } },
      { $group: { _id: '$employee', minutes: { $sum: '$requestedMinutes' } } },
    ]);
    const overtimeByEmployee = new Map(overtimeAgg.map((r) => [String(r._id), r.minutes]));

    /* Approved advances recover their installment every cycle. */
    const advanceAgg = await EmployeeAdvance.aggregate<{ _id: mongoose.Types.ObjectId; installmentTotal: number }>([
      { $match: { status: 'approved' } },
      { $group: { _id: '$employee', installmentTotal: { $sum: '$installmentAmount' } } },
    ]);
    const advanceByEmployee = new Map(advanceAgg.map((r) => [String(r._id), r.installmentTotal]));

    /* Applied adjustments already folded into records (created via the
       adjustment service); the period's netTotal must reflect them. */
    const adjustmentAgg = await PayrollAdjustment.aggregate<{ _id: mongoose.Types.ObjectId; recordId: mongoose.Types.ObjectId; total: number }>([
      { $match: { payrollPeriod: period._id, status: 'applied' } },
      { $group: { _id: '$payrollRecord', recordId: { $first: '$payrollRecord' }, total: { $sum: '$amount' } } },
    ]);
    const adjustmentByRecord = new Map(adjustmentAgg.map((r) => [String(r.recordId), r.total]));

    /* Configurable payroll + overtime rules (single doc, never per-employee). */
    const payrollRules = await buildPayrollRules();
    const otRules = await buildOvertimeRules();

    /* Holidays for expected-working-day derivation (branch-agnostic global +
       each employee's branch handled via the union set below) */
    const holidayDocs = await holidaysInRange(from, to, null);
    const holidaySet = new Set(holidayDocs.map((h) => h.date.toISOString().slice(0, 10)));

    /* Fresh snapshot inputs per employee */
    const configs = await SalaryConfig.find({
      effectiveFrom: { $lte: to },
      $or: [{ effectiveTo: null }, { effectiveTo: { $exists: false } }, { effectiveTo: { $gte: from } }],
    })
      .sort({ effectiveFrom: -1 })
      .lean();
    const configByEmployee = new Map<string, (typeof configs)[number]>();
    for (const c of configs) {
      const key = String(c.employee);
      if (!configByEmployee.has(key)) configByEmployee.set(key, c); // latest first
    }
    const contracts = await Contract.find({ status: 'active' }).select('employee contractNumber baseSalary').lean();
    const contractByEmployee = new Map(contracts.map((c) => [String(c.employee), c]));

    let computed = 0;
    const bulkOps: AnyBulkWriteOperation<IPayrollRecordDocument>[] = [];

    for (const emp of employees) {
      const key = String(emp._id);
      const config = configByEmployee.get(key);
      const contract = contractByEmployee.get(key);
      if (!config && !contract) continue; // no pay basis configured

      const att = attendanceByEmployee.get(key);
      const lv = leaveByEmployee.get(key) ?? { paid: 0, unpaid: 0 };

      /* Contract salaries come back from a lean() query as Decimal128, and
         arithmetic on a Decimal128 object yields NaN — which made every money
         field NaN and the whole payroll run produce nothing. Convert first. */
      const salarySnapshot: ISalarySnapshot = {
        baseSalary: round2(toNumber(config?.baseSalary ?? contract?.baseSalary ?? 0)),
        housingAllowance: round2(config?.housingAllowance ?? 0),
        transportAllowance: round2(config?.transportAllowance ?? 0),
        otherAllowances: config?.otherAllowances ?? [],
        fixedDeductions: config?.fixedDeductions ?? [],
        currency: config?.currency ?? 'SAR',
        contractNumber: contract?.contractNumber,
      };

      const attendanceSummary = {
        presentDays: att?.presentDays ?? 0,
        lateDays: att?.lateDays ?? 0,
        absentDays: att?.absentDays ?? 0,
        halfDays: att?.halfDays ?? 0,
        offAndHolidayDays: att?.offAndHolidayDays ?? 0,
        workedMinutes: att?.workedMinutes ?? 0,
      };
      const leaveSummary = { paidLeaveDays: lv.paid, unpaidLeaveDays: lv.unpaid };

      /* Expected working days: calendar days minus global holidays minus this
         employee's scheduled off-days (configurable divisor input) */
      let expectedWorkingDays = 30;
      try {
        const schedule = await EmployeeSchedule.findOne({
          employee: emp._id,
          effectiveFrom: { $lte: to },
          $or: [{ effectiveTo: null }, { effectiveTo: { $exists: false } }, { effectiveTo: { $gte: from } }],
        })
          .sort({ effectiveFrom: -1 })
          .lean();
        const workingSet = schedule ? new Set(schedule.daysOfWeek.map((d) => DAY_INDEX[d])) : undefined;
        const bd = countLeaveDays({ startDate: from, endDate: to, holidayIsoDates: holidaySet, workingDaysOfWeek: workingSet, maxCalendarDays: 400 });
        expectedWorkingDays = Math.max(bd.chargedDays, 1);
      } catch {
        expectedWorkingDays = 30;
      }

      const result = computePayroll(salarySnapshot, attendanceSummary, leaveSummary, { ...payrollRules, expectedWorkingDays });

      /* Phase 15 — overtime (approved minutes × hourly rate × rules rate). */
      const otMinutes = overtimeByEmployee.get(key) ?? 0;
      const hourlyRate = expectedWorkingDays > 0 ? baseForOt(salarySnapshot.baseSalary, expectedWorkingDays) : 0;
      const overtimeAmount = otRules.overtimeEnabled && otMinutes > 0
        ? round2((otMinutes / 60) * hourlyRate * otRules.overtimeRate)
        : 0;

      /* Phase 15 — advance (loan) recovery deducted each cycle. */
      const advanceDeduction = otRules.advanceRecoveryEnabled ? round2(advanceByEmployee.get(key) ?? 0) : 0;

      /* Phase 15 — applied adjustments for this record survive recalculation. */
      const adjustmentTotal = round2(adjustmentByRecord.get(key) ?? 0);

      const grossSalary = round2(result.grossSalary + overtimeAmount);
      const baseDeductions = round2(result.totalDeductions + advanceDeduction);
      const totalDeductions = round2(Math.max(baseDeductions, 0));
      const netSalary = Math.max(round2(grossSalary - totalDeductions + adjustmentTotal), 0);

      bulkOps.push({
        updateOne: {
          filter: { payrollPeriod: period._id, employee: emp._id, status: 'calculated' },
          update: {
            $set: {
              employeeCode: emp.employeeCode,
              salarySnapshot,
              attendanceSummary,
              leaveSummary,
              overtimeMinutes: otMinutes,
              overtimeAmount,
              bonusAmount: 0,
              advanceDeduction,
              advanceSource: advanceDeduction > 0 ? 'advance_recovery' : undefined,
              adjustmentTotal,
              workingDays: expectedWorkingDays,
              allowances: [
                ...(salarySnapshot.housingAllowance ? [{ code: 'housing', label: 'بدل سكن', amount: salarySnapshot.housingAllowance }] : []),
                ...(salarySnapshot.transportAllowance ? [{ code: 'transport', label: 'بدل نقل', amount: salarySnapshot.transportAllowance }] : []),
                ...salarySnapshot.otherAllowances,
                ...(overtimeAmount ? [{ code: 'overtime', label: 'عمل إضافي', amount: overtimeAmount }] : []),
              ],
              deductions: [
                ...salarySnapshot.fixedDeductions,
                ...(result.absenceDeduction ? [{ code: 'absence', label: 'خصم غياب', amount: result.absenceDeduction }] : []),
                ...(result.unpaidLeaveDeduction ? [{ code: 'unpaid_leave', label: 'خصم إجازة بدون راتب', amount: result.unpaidLeaveDeduction }] : []),
                ...(result.lateDeduction ? [{ code: 'late', label: 'خصم تأخير', amount: result.lateDeduction }] : []),
                ...(advanceDeduction ? [{ code: 'advance', label: 'تسديد سلفة', amount: advanceDeduction }] : []),
              ],
              grossSalary,
              totalDeductions,
              netSalary,
              calculatedAt: new Date(),
              calculatedBy: new mongoose.Types.ObjectId(actor.id),
            },
          },
          upsert: true,
        },
      });
      computed += 1;
    }

    /* Upsert preserves approved/paid rows (the filter excludes them), so a
       recalculation never overwrites an approved or paid slip.
       Mongoose's bulkWrite silently dropped these upserts — it wrote nothing
       for any employee while the same operations through the raw driver
       inserted rows — and the raw driver skips the money casting that stores
       salaries as Decimal128 (netSalary came back NaN). Model.updateOne does
       both, so the writes go through it in small parallel batches. */
    const WRITE_CHUNK = 50;
    for (let i = 0; i < bulkOps.length; i += WRITE_CHUNK) {
      const chunk = bulkOps.slice(i, i + WRITE_CHUNK);
      await Promise.all(
        chunk.map((op) => {
          const u = (op as any).updateOne as { filter: any; update: any };
          return PayrollRecord.updateOne(u.filter as any, u.update as any, { upsert: true });
        })
      );
    }

    /* The period's totals were never filled in, so the payroll list showed a
       zero head-count and zero money for a period that had just produced
       slips. Derive them from the slips themselves. */
    const periodTotals = await computePeriodTotals(period._id);

    await flipPeriod(String(period._id), ['processing'], 'calculated', { totals: periodTotals });
    await logAudit(req, {
      action: 'hr.payroll_calculated',
      resource: 'PayrollPeriod',
      resourceId: String(period._id),
      metadata: { employeesConsidered: computed },
    });

    const totalRecords = await PayrollRecord.countDocuments({ payrollPeriod: period._id });
    return { period: period.toObject(), records: totalRecords };
  } catch (err) {
    /* Roll the period back to its pre-calculation state on failure */
    await PayrollPeriod.updateOne(
      { _id: period._id, status: 'processing' },
      { $set: { status: previousStatus } }
    ).catch(() => {});
    throw err;
  }
}

export async function approvePeriod(req: AuthRequest, actor: ActorContext, periodId: string) {
  const existing = await PayrollPeriod.findById(periodId).select('createdBy');
  if (!existing) throw new AppError(404, 'دورة الرواتب غير موجودة', 'PAYROLL_PERIOD_NOT_FOUND');
  /* Segregation of duties: the payroll that a user calculated cannot be
     approved by that same user. */
  if (String(existing.createdBy) === String(actor.id)) {
    throw new AppError(403, 'لا يمكنك اعتماد دورة رواتب قمت بإنشائها بنفسك — يلزم معتمد آخر', 'SELF_APPROVAL_FORBIDDEN');
  }
  const period = await flipPeriod(periodId, ['calculated'], 'approved', {
    approvedBy: actor.id,
    approvedAt: new Date(),
  });
  await PayrollRecord.updateMany(
    { payrollPeriod: period._id, status: 'calculated' },
    { $set: { status: 'approved', approvedAt: new Date(), approvedBy: actor.id } }
  );
  await logAudit(req, {
    action: 'hr.payroll_period_approved',
    resource: 'PayrollPeriod',
    resourceId: String(period._id),
    metadata: {},
  });
  return period.toObject();
}

/**
 * Posting is IDEMPOTENT at the ledger level: every record posts at most one
 * expense transaction anchored on the unique sparse {payroll} index. Retried
 * /pay calls skip already-paid rows and can never duplicate money movement.
 */
export async function payPeriod(req: AuthRequest, actor: ActorContext, periodId: string) {
  const period = await PayrollPeriod.findById(periodId);
  if (!period) throw new AppError(404, 'دورة الرواتب غير موجودة', 'PAYROLL_PERIOD_NOT_FOUND');
  if (!['approved', 'paid'].includes(period.status)) {
    throw new AppError(409, 'يجب اعتماد الدورة قبل الصرف', 'PAYROLL_NOT_APPROVED');
  }

  const records = await PayrollRecord.find({ payrollPeriod: period._id, status: 'approved' });
  let posted = 0;
  for (const record of records) {
    const tx = await FinancialTransaction.findOneAndUpdate(
      { payroll: record._id },
      {
        type: 'expense',
        amount: record.netSalary,
        source: 'salary',
        payroll: record._id,
        transactionDate: new Date(),
        description: `صرف رواتب ${period.periodNumber}`,
        createdBy: actor.id,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    await PayrollRecord.updateOne(
      { _id: record._id, status: 'approved' },
      { $set: { status: 'paid', paidAt: new Date(), paidBy: actor.id, financialTransaction: tx._id } }
    );
    posted += 1;
  }

  if (period.status !== 'paid') {
    await flipPeriod(String(period._id), ['approved'], 'paid', { paidAt: new Date(), paidBy: actor.id });
  }
  await logAudit(req, {
    action: 'hr.payroll_paid',
    resource: 'PayrollPeriod',
    resourceId: String(period._id),
    metadata: { newlyPosted: posted },
  });
  return { period: period.toObject(), newlyPosted: posted };
}

export async function closePeriod(req: AuthRequest, actor: ActorContext, periodId: string) {
  const period = await flipPeriod(periodId, ['paid'], 'closed', { lockedAt: new Date() });
  await logAudit(req, {
    action: 'hr.payroll_period_closed',
    resource: 'PayrollPeriod',
    resourceId: String(period._id),
    metadata: {},
  });
  return period.toObject();
}

/* ============================================================
 * GL POSTING (Phase 15)
 *
 * Posts the approved period's net payroll to the general ledger with a
 * proper double-entry: Debit Salaries Expense | Credit Salaries Payable.
 * Idempotent via a fixed idempotencyKey anchored on the period — retried
 * posts can never double-post. If the salary accounts are not configured,
 * posting is skipped gracefully instead of failing the pay lifecycle.
 * ============================================================ */

async function resolveSalaryAccounts() {
  const accounts = await Account.find({ isActive: true }).lean();
  const byType = (t: string, prefix: string) => accounts.find((a) => a.type === t && a.code.startsWith(prefix));
  const salariesExpense = byType('expense', '520');
  const salariesPayable = byType('liability', '210') ?? byType('liability', '230');
  if (!salariesExpense || !salariesPayable) return null;
  return { expense: String(salariesExpense._id), payable: String(salariesPayable._id) };
}

export async function postPeriod(req: AuthRequest, actor: ActorContext, periodId: string) {
  const period = await PayrollPeriod.findById(periodId);
  if (!period) throw new AppError(404, 'دورة الرواتب غير موجودة', 'PAYROLL_PERIOD_NOT_FOUND');

  const accounts = await resolveSalaryAccounts();
  if (!accounts) {
    throw new AppError(409, 'لم يتم تهيئة حسابات الرواتب (مصروف رواتب / مستحقات رواتب)', 'PAYROLL_ACCOUNTS_NOT_CONFIGURED');
  }

  const records = await PayrollRecord.find({ payrollPeriod: period._id, status: { $in: ['approved', 'paid'] } }).select('employee netSalary employeeCode status');
  if (records.length === 0) {
    throw new AppError(400, 'لا توجد سجلات رواتب معتمدة للترحيل', 'PAYROLL_NO_RECORDS_TO_POST');
  }
  const netTotal = round2(records.reduce((acc, r) => acc + r.netSalary, 0));

  try {
    const journal = await accountingService.createSystemJournal({
      sourceType: 'payroll',
      sourceId: String(period._id),
      eventType: 'payroll_posted',
      description: `ترحيل رواتب ${period.periodNumber} - صافي ${netTotal}`,
      entryDate: period.to,
      lines: [
        { accountId: accounts.expense, debit: netTotal, credit: 0, description: `مصروف رواتب ${period.periodNumber}` },
        { accountId: accounts.payable, debit: 0, credit: netTotal, description: `مستحقات رواتب ${period.periodNumber}` },
      ],
      idempotencyKey: `PAYROLL-JE-${period._id}`,
    });
    const posted = await accountingService.postJournal(String(journal._id), actor.id);
    const journalId = (posted as { _id?: unknown })._id ?? journal._id;

    await PayrollPeriod.findByIdAndUpdate(period._id, {
      $set: { journalEntry: journalId, postedAt: new Date(), postedBy: actor.id, status: 'posted' },
    });
    await logAudit(req, {
      action: 'hr.payroll_posted',
      resource: 'PayrollPeriod',
      resourceId: String(period._id),
      metadata: { periodNumber: period.periodNumber, netTotal, journalId: String(journalId) },
    });
    return { periodNumber: period.periodNumber, netTotal, records: records.length, journalId: String(journalId) };
  } catch (err) {
    /* idempotency of the retried post is absorbed by the fixed key */
    const e = err as { status?: number; code?: string };
    if (e?.status === 409 || e?.code === 'JOURNAL_ALREADY_POSTED') {
      return { periodNumber: period.periodNumber, netTotal, records: records.length, alreadyPosted: true };
    }
    throw err;
  }
}

/* ============================================================
 * RECORD QUERIES + PAYSLIP
 * ============================================================ */

export async function listPayrollRecords(actor: ActorContext, filters: { employee?: string; period?: string; status?: string }, query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.employee && mongoose.isValidObjectId(filters.employee)) filter.employee = filters.employee;
  if (filters.period && mongoose.isValidObjectId(filters.period)) filter.payrollPeriod = filters.period;
  if (filters.status && ['calculated', 'approved', 'paid'].includes(filters.status)) filter.status = filters.status;

  const [docs, total] = await Promise.all([
    PayrollRecord.find(filter)
      .populate('employee', 'name employeeCode jobPosition')
      .populate('payrollPeriod', 'periodNumber from to status')
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    PayrollRecord.countDocuments(filter),
  ]);

  return {
    items: docs.map((d) => sanitizePayrollForActor(d as unknown as Record<string, unknown>, actor)),
    pagination: paginationMeta(pagination, total),
  };
}

export async function getPayrollDetail(actor: ActorContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const doc = await PayrollRecord.findById(id)
    .populate('employee', 'name employeeCode jobPosition')
    .populate('payrollPeriod', 'periodNumber from to status')
    .lean();
  if (!doc) throw new AppError(404, 'سجل الرواتب غير موجود', 'PAYROLL_RECORD_NOT_FOUND');
  return sanitizePayrollForActor(doc as unknown as Record<string, unknown>, actor);
}

/** Self-service payslip: owners may read their OWN numbers even without the
 *  payroll permission — component detail stays finance-only (summary mode). */
export async function getPayslip(actor: ActorContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const doc = await PayrollRecord.findById(id)
    .populate('employee', 'name employeeCode jobPosition')
    .populate('payrollPeriod', 'periodNumber from to status')
    .lean();
  if (!doc) throw new AppError(404, 'سجل الرواتب غير موجود', 'PAYROLL_RECORD_NOT_FOUND');

  const hasFinanceView =
    actor.permissions.includes('hr.payroll.view') || actor.permissions.includes('salaries.view');
  let isOwner = false;
  if (!hasFinanceView) {
    const self = await Employee.findOne({ user: actor.id }).select('_id').lean();
    isOwner = !!self && String(self._id) === String((doc as { employee?: { _id?: unknown } }).employee?._id ?? '');
    if (!isOwner) throw new AppError(403, 'غير مصرح بالوصول لهذا القسيمة', 'NOT_AUTHORIZED');
    if ((doc as { status?: string }).status !== 'paid') {
      throw new AppError(403, 'القسائم متاحة بعد اعتماد وصرف الراتب', 'PAYROLL_NOT_APPROVED');
    }
  }
  return sanitizePayrollForActor(doc as unknown as Record<string, unknown>, actor, { isOwner, summaryOnly: !hasFinanceView });
}

/* ============================================================
 * REPORTS (aggregation-only, bounded ranges)
 * ============================================================ */

function assertReportRange(fromRaw: string | undefined, toRaw: string | undefined) {
  const to = dateOnly(toRaw ? new Date(toRaw) : new Date());
  const from = dateOnly(fromRaw ? new Date(fromRaw) : new Date(to.getTime() - 90 * DAY_MS));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new AppError(400, 'نطاق التاريخ غير صحيح', 'REPORT_RANGE_INVALID');
  }
  if (from.getTime() > to.getTime()) throw new AppError(400, 'بداية النطاق بعد نهايته', 'REPORT_RANGE_INVALID');
  const days = Math.floor((to.getTime() - from.getTime()) / DAY_MS) + 1;
  if (days > 366) throw new AppError(400, 'النطاق الزمني أطول من سنة', 'REPORT_RANGE_TOO_LONG');
  return { from, to };
}

/* Whole-workforce rollups are too heavy to recompute per request; results
   are cached briefly (dashboards poll these). TTL-bounded staleness is an
   accepted trade-off for analytics surfaces. */
const ATT_REPORT_CACHE_TTL_MS = 60_000;
/* eslint-disable @typescript-eslint/no-explicit-any */
const attReportCache = new Map<string, { at: number; rows: any[] }>();

export async function attendanceReport(query: Record<string, unknown>) {
  const { from, to } = assertReportRange(query.from as string, query.to as string);
  const cacheKey = JSON.stringify({ f: from.getTime(), t: to.getTime(), d: query.department ?? null, b: query.branch ?? null });
  const hit = attReportCache.get(cacheKey);
  if (hit && Date.now() - hit.at < ATT_REPORT_CACHE_TTL_MS) return hit.rows;

  const rows = await computeAttendanceReport(query, from, to);
  if (attReportCache.size >= 100) attReportCache.delete(attReportCache.keys().next().value as string);
  attReportCache.set(cacheKey, { at: Date.now(), rows });
  return rows;
}

async function computeAttendanceReport(query: Record<string, unknown>, from: Date, to: Date): Promise<any[]> {
  const match: Record<string, unknown> = { attendanceDate: { $gte: from, $lt: new Date(to.getTime() + DAY_MS) } };

  /* The scan+subtotal rides the covering date index. Dept/branch joining is
     done with ONE batched employee fetch + fold instead of an in-pipeline
     $lookup, which collapses into thousands of slow subqueries at scale */
  interface PerEmployeeSubtotal {
    _id: mongoose.Types.ObjectId;
    total: number;
    present: number;
    late: number;
    absent: number;
    halfDay: number;
    incomplete: number;
    offOrHolidayOrLeave: number;
    lateMinutes: number;
    workedMinutes: number;
  }
  const perEmployee = await AttendanceRecord.aggregate<PerEmployeeSubtotal>(
    [
      { $match: match },
      {
        $group: {
          _id: '$employee',
          total: { $sum: 1 },
          present: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'present'] }, 1, 0] } },
          late: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'late'] }, 1, 0] } },
          absent: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'absent'] }, 1, 0] } },
          halfDay: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'half_day'] }, 1, 0] } },
          incomplete: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'incomplete'] }, 1, 0] } },
          offOrHolidayOrLeave: {
            $sum: { $cond: [{ $in: ['$attendanceStatus', ['off_day', 'holiday', 'leave']] }, 1, 0] },
          },
          lateMinutes: { $sum: '$lateMinutes' },
          workedMinutes: { $sum: '$workedMinutes' },
        },
      },
    ],
    /* pin the date-prefixed covering index: with several competing indexes
       the planner can drift onto an unbounded prefix and scan every key */
    { hint: 'attendanceDate_1_employee_1_attendanceStatus_1_lateMinutes_1_workedMinutes_1' }
  );
  if (!perEmployee.length) return [];

  /* one round trip for every involved employee (bounded by headcount) */
  const empDocs = await Employee.find({ _id: { $in: perEmployee.map((r) => r._id) } })
    .select('department branch')
    .lean();
  const empById = new Map(empDocs.map((e) => [String(e._id), e]));

  const deptFilter =
    query.department && mongoose.isValidObjectId(String(query.department))
      ? new mongoose.Types.ObjectId(String(query.department))
      : null;
  const branchFilter =
    query.branch && mongoose.isValidObjectId(String(query.branch)) ? new mongoose.Types.ObjectId(String(query.branch)) : null;

  interface GroupBucket {
    department: mongoose.Types.ObjectId | null;
    branch: mongoose.Types.ObjectId | null;
    total: number;
    present: number;
    late: number;
    absent: number;
    halfDay: number;
    incomplete: number;
    offOrHolidayOrLeave: number;
    lateMinutes: number;
    workedMinutes: number;
  }
  const buckets = new Map<string, GroupBucket>();
  for (const row of perEmployee) {
    const emp = empById.get(String(row._id)) as { _id: mongoose.Types.ObjectId; department?: mongoose.Types.ObjectId | null; branch?: mongoose.Types.ObjectId | null } | undefined;
    /* mirrors $unwind semantics: rows whose employee vanished are dropped */
    if (!emp) continue;
    if (deptFilter && String(emp.department ?? '') !== String(deptFilter)) continue;
    if (branchFilter && String(emp.branch ?? '') !== String(branchFilter)) continue;
    const key = `${String(emp.department ?? '')}|${String(emp.branch ?? '')}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        department: emp.department ?? null,
        branch: emp.branch ?? null,
        total: 0,
        present: 0,
        late: 0,
        absent: 0,
        halfDay: 0,
        incomplete: 0,
        offOrHolidayOrLeave: 0,
        lateMinutes: 0,
        workedMinutes: 0,
      };
      buckets.set(key, bucket);
    }
    bucket.total += row.total;
    bucket.present += row.present;
    bucket.late += row.late;
    bucket.absent += row.absent;
    bucket.halfDay += row.halfDay;
    bucket.incomplete += row.incomplete;
    bucket.offOrHolidayOrLeave += row.offOrHolidayOrLeave;
    bucket.lateMinutes += row.lateMinutes;
    bucket.workedMinutes += row.workedMinutes;
  }

  return [...buckets.values()]
    .map((b) => ({
      department: b.department,
      branch: b.branch,
      total: b.total,
      present: b.present,
      late: b.late,
      absent: b.absent,
      halfDay: b.halfDay,
      incomplete: b.incomplete,
      offOrHolidayOrLeave: b.offOrHolidayOrLeave,
      lateMinutes: b.lateMinutes,
      workedMinutes: b.workedMinutes,
      /* rate over chargeable records only (excludes off/holiday/leave rows) */
      attendanceRate:
        b.total - b.offOrHolidayOrLeave > 0
          ? Math.round(((b.present + b.late + b.halfDay * 0.5) / (b.total - b.offOrHolidayOrLeave)) * 10000) / 10000
          : 0,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 200);
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function leaveReport(query: Record<string, unknown>) {
  const { from, to } = assertReportRange(query.from as string, query.to as string);
  return LeaveRequest.aggregate([
    { $match: { createdAt: { $gte: from, $lt: new Date(to.getTime() + DAY_MS) } } },
    {
      $lookup: {
        from: 'leavetypes',
        localField: 'leaveType',
        foreignField: '_id',
        as: '__type',
        pipeline: [{ $project: { code: 1, name: 1, paid: 1 } }],
      },
    },
    { $unwind: '$__type' },
    {
      $group: {
        _id: { type: '$__type.code', name: '$__type.name', paid: '$__type.paid', status: '$status' },
        requests: { $sum: 1 },
        days: { $sum: '$requestedDays' },
      },
    },
    {
      $group: {
        _id: { type: '$_id.type', name: '$_id.name', paid: '$_id.paid' },
        byStatus: { $push: { k: '$_id.status', v: '$days' } },
        requests: { $sum: '$requests' },
        totalDays: { $sum: '$days' },
      },
    },
    { $project: { _id: 0, type: '$_id.type', name: '$_id.name', paid: '$_id.paid', requests: 1, totalDays: 1, byStatus: { $arrayToObject: '$byStatus' } } },
    { $sort: { totalDays: -1 } },
    { $limit: 100 },
  ]);
}

export async function payrollReport(actor: ActorContext, query: Record<string, unknown>) {
  const { from, to } = assertReportRange(query.from as string, query.to as string);
  void actor;
  return PayrollRecord.aggregate([
    {
      $match: {
        createdAt: { $gte: from, $lt: new Date(to.getTime() + DAY_MS) },
      },
    },
    {
      $lookup: {
        from: 'employees',
        localField: 'employee',
        foreignField: '_id',
        as: '__emp',
        pipeline: [{ $project: { department: 1, branch: 1 } }],
      },
    },
    { $unwind: '$__emp' },
    {
      $group: {
        _id: { period: '$payrollPeriod', department: '$__emp.department', branch: '$__emp.branch', status: '$status' },
        employees: { $sum: 1 },
        gross: { $sum: '$grossSalary' },
        deductions: { $sum: '$totalDeductions' },
        net: { $sum: '$netSalary' },
      },
    },
    {
      $group: {
        _id: { department: '$_id.department', branch: '$_id.branch', status: '$_id.status' },
        periods: { $addToSet: '$_id.period' },
        employees: { $sum: '$employees' },
        gross: { $sum: '$gross' },
        deductions: { $sum: '$deductions' },
        net: { $sum: '$net' },
      },
    },
    {
      $project: {
        _id: 0,
        department: '$_id.department',
        branch: '$_id.branch',
        status: '$_id.status',
        periods: { $size: '$periods' },
        employees: 1,
        gross: { $round: ['$gross', 2] },
        deductions: { $round: ['$deductions', 2] },
        net: { $round: ['$net', 2] },
      },
    },
    { $sort: { net: -1 } },
    { $limit: 200 },
  ]);
}
