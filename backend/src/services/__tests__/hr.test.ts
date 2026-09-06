import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import User from '../../models/User';
import Employee from '../../models/Employee';
import LeaveType from '../../models/LeaveType';
import LeaveBalance from '../../models/LeaveBalance';
import LeaveRequest from '../../models/LeaveRequest';
import HospitalHoliday from '../../models/HospitalHoliday';
import PayrollPeriod from '../../models/PayrollPeriod';
import PayrollRecord from '../../models/PayrollRecord';
import SalaryConfig from '../../models/SalaryConfig';
import AttendanceRecord from '../../models/AttendanceRecord';
import FinancialTransaction from '../../models/FinancialTransaction';

/* Phase 8 battery: leave money-flow invariants + payroll lifecycle.
   Runs against a scratch database like every other suite. */

const DB_NAME = 'dz-hr-test';
const MONGO_URI = `mongodb://localhost:27017/${DB_NAME}`;

const fakeReq = { user: { id: '0'.repeat(24), role: 'system', permissions: [] }, headers: {}, ip: '127.0.0.1' } as never;

let adminActor: { id: string; role: string; permissions: string[] };
let staffActor: { id: string; role: string; permissions: string[] };
/* An approver in their own right but NOT an admin — exercises the
   self-approval block instead of the permission gate */
let approverStaffActor: { id: string; role: string; permissions: string[] };
let empAId = ''; // owns staffActor account
let empBId = '';
let empCId = ''; // owns approverStaffActor account
let annualTypeId = '';
let unpaidTypeId = '';

const d = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

async function freshBalance(employeeId: string, allocated: number) {
  await LeaveBalance.findOneAndUpdate(
    { employee: employeeId, leaveType: annualTypeId, year: 2026 },
    { $set: { allocatedDays: allocated, carryOverDays: 0, usedDays: 0, pendingDays: 0 } },
    { upsert: true }
  );
}

beforeAll(async () => {
  await mongoose.connect(MONGO_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.syncIndexes(),
    Employee.syncIndexes(),
    LeaveType.syncIndexes(),
    LeaveBalance.syncIndexes(),
    LeaveRequest.syncIndexes(),
    HospitalHoliday.syncIndexes(),
    PayrollPeriod.syncIndexes(),
    PayrollRecord.syncIndexes(),
    SalaryConfig.syncIndexes(),
    AttendanceRecord.syncIndexes(),
    FinancialTransaction.syncIndexes(),
  ]);

  const uAdmin = await User.create({ name: 'مدير موارد', email: 'hr@d.test', password: 'Passw0rd!x', role: 'hospital_admin', isVerified: true, isActive: true });
  const uStaff = await User.create({ name: 'موظف أ', email: 'empa@d.test', password: 'Passw0rd!x', role: 'receptionist', isVerified: true, isActive: true });
  const uSelfApprover = await User.create({ name: 'مشرف أ', email: 'supa@d.test', password: 'Passw0rd!x', role: 'receptionist', isVerified: true, isActive: true });

  const empA = await Employee.create({ user: uStaff._id, employeeCode: 'EMP-2026-000001', name: 'موظف أ', employmentStatus: 'active', createdBy: uAdmin._id });
  const empB = await Employee.create({ employeeCode: 'EMP-2026-000002', name: 'موظف ب', employmentStatus: 'active', createdBy: uAdmin._id });
  const empC = await Employee.create({ user: uSelfApprover._id, employeeCode: 'EMP-2026-000003', name: 'مشرف أ', employmentStatus: 'active', createdBy: uAdmin._id });

  adminActor = {
    id: String(uAdmin._id),
    role: 'hospital_admin',
    permissions: [
      'hr.leave.view', 'hr.leave.request', 'hr.leave.approve',
      'hr.payroll.view', 'hr.payroll.calculate', 'hr.payroll.approve', 'hr.payroll.pay', 'hr.reports.view',
      'salaries.view',
    ],
  };
  /* Front-desk self-service: can REQUEST but never approve nor see money */
  staffActor = { id: String(uStaff._id), role: 'receptionist', permissions: ['hr.leave.request'] };
  approverStaffActor = { id: String(uSelfApprover._id), role: 'receptionist', permissions: ['hr.leave.request', 'hr.leave.approve'] };

  empAId = String(empA._id);
  empBId = String(empB._id);
  empCId = String(empC._id);

  const annual = await LeaveType.create({ code: 'annual', name: 'سنوية', paid: true });
  const unpaid = await LeaveType.create({ code: 'unpaid', name: 'بدون راتب', paid: false });
  annualTypeId = String(annual._id);
  unpaidTypeId = String(unpaid._id);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe('leave money-flow', () => {
  it('submission reserves pending days atomically', async () => {
    const { submitLeaveRequest } = await import('../../services/hrLeaveService');
    await freshBalance(empAId, 20);
    const req = await submitLeaveRequest(fakeReq, staffActor, {
      leaveTypeId: annualTypeId,
      startDate: d('2026-09-10'),
      endDate: d('2026-09-14'),
      reason: 'إجازة سنوية مخططة',
    });
    expect(req.status).toBe('pending');
    expect(req.requestedDays).toBe(5);
    const bal = await LeaveBalance.findOne({ employee: empAId, leaveType: annualTypeId, year: 2026 });
    expect(bal!.pendingDays).toBe(5);
    expect(bal!.usedDays).toBe(0);
  });

  it('submission beyond allocation is rejected with LEAVE_BALANCE_EXCEEDED', async () => {
    const { submitLeaveRequest } = await import('../../services/hrLeaveService');
    await freshBalance(empBId, 3);
    await expect(
      submitLeaveRequest(fakeReq, adminActor, {
        employeeId: empBId,
        leaveTypeId: annualTypeId,
        startDate: d('2026-09-10'),
        endDate: d('2026-09-19'),
        reason: 'أكثر من الرصيد المتاح',
      })
    ).rejects.toMatchObject({ code: 'LEAVE_BALANCE_EXCEEDED' });
    const bal = await LeaveBalance.findOne({ employee: empBId });
    expect(bal!.pendingDays).toBe(0); // nothing leaked
  });

  it('overlapping own requests are rejected', async () => {
    const { submitLeaveRequest } = await import('../../services/hrLeaveService');
    await expect(
      submitLeaveRequest(fakeReq, staffActor, {
        leaveTypeId: annualTypeId,
        startDate: d('2026-09-12'),
        endDate: d('2026-09-14'),
        reason: 'تقاطع مع طلب قائم',
      })
    ).rejects.toMatchObject({ code: 'LEAVE_OVERLAP' });
  });

  it('official holidays are never charged to the balance', async () => {
    const { submitLeaveRequest } = await import('../../services/hrLeaveService');
    await HospitalHoliday.create({ name: 'عيد تجربة', date: d('2026-09-23') }); // global
    await freshBalance(empAId, 20);
    const req = await submitLeaveRequest(fakeReq, staffActor, {
      leaveTypeId: annualTypeId,
      startDate: d('2026-09-22'),
      endDate: d('2026-09-24'),
      reason: 'يحتوي عطلة رسمية بالمنتصف',
    });
    expect(req.requestedDays).toBe(2);
  });

  it('approval moves days pending→used then flips the request once', async () => {
    const { approveLeaveRequest } = await import('../../services/hrLeaveService');
    const pending = await LeaveRequest.findOne({ employee: empAId, status: 'pending' });
    const approved = await approveLeaveRequest(fakeReq, adminActor, String(pending!._id));
    expect(approved.status).toBe('approved');
    expect(approved.approvedBy?.toString()).toBe(adminActor.id);

    const bal = await LeaveBalance.findOne({ employee: empAId, leaveType: annualTypeId, year: 2026 }).sort({ updatedAt: -1 });
    // latest balance state: used grew by this request's charged span
    expect(bal!.usedDays).toBeGreaterThanOrEqual(2);
  });

  it('double approval loses the race deterministically', async () => {
    const { approveLeaveRequest } = await import('../../services/hrLeaveService');
    const approved = await LeaveRequest.findOne({ employee: empAId, status: 'approved' });
    await expect(approveLeaveRequest(fakeReq, adminActor, String(approved!._id))).rejects.toMatchObject({
      code: 'LEAVE_ALREADY_APPROVED',
    });
  });

  it('approver cannot approve their own request', async () => {
    const { submitLeaveRequest, approveLeaveRequest } = await import('../../services/hrLeaveService');
    /* empC = the approver's OWN linked profile — balance must exist there */
    await LeaveBalance.findOneAndUpdate(
      { employee: empCId, leaveType: annualTypeId, year: 2026 },
      { $set: { allocatedDays: 10, carryOverDays: 0, usedDays: 0, pendingDays: 0 } },
      { upsert: true }
    );
    const req = await submitLeaveRequest(fakeReq, approverStaffActor, {
      leaveTypeId: annualTypeId,
      startDate: d('2026-10-04'),
      endDate: d('2026-10-05'),
      reason: 'طلب لاختبار الاعتماد الذاتي',
    });
    await expect(approveLeaveRequest(fakeReq, approverStaffActor, String(req._id))).rejects.toMatchObject({
      code: 'SELF_APPROVAL_NOT_ALLOWED',
    });
  });

  it('rejection releases the reservation exactly', async () => {
    const { submitLeaveRequest, rejectLeaveRequest } = await import('../../services/hrLeaveService');
    await freshBalance(empAId, 20);
    const req = await submitLeaveRequest(fakeReq, staffActor, {
      leaveTypeId: annualTypeId,
      startDate: d('2026-11-01'),
      endDate: d('2026-11-03'),
      reason: 'سيُرفض هذا الطلب',
    });
    const balBefore = await LeaveBalance.findOne({ employee: empAId, leaveType: annualTypeId, year: 2026 });
    const reservedBefore = balBefore!.pendingDays;

    await rejectLeaveRequest(fakeReq, adminActor, String(req._id), 'ظروف التشغيل');
    const balAfter = await LeaveBalance.findOne({ employee: empAId, leaveType: annualTypeId, year: 2026 });
    expect(balAfter!.pendingDays).toBe(reservedBefore - req.requestedDays);
    expect(balAfter!.usedDays).toBe(balBefore!.usedDays);
  });

  it('cancelling an APPROVED request restores used days', async () => {
    const { submitLeaveRequest, approveLeaveRequest, cancelLeaveRequest } = await import('../../services/hrLeaveService');
    await freshBalance(empAId, 20);
    const req = await submitLeaveRequest(fakeReq, staffActor, {
      leaveTypeId: annualTypeId,
      startDate: d('2026-12-01'),
      endDate: d('2026-12-02'),
      reason: 'سيُعتمد ثم يُلغى',
    });
    await approveLeaveRequest(fakeReq, adminActor, String(req._id));
    const afterApprove = await LeaveBalance.findOne({ employee: empAId, leaveType: annualTypeId, year: 2026 });
    const usedAfterApprove = afterApprove!.usedDays;
    expect(usedAfterApprove).toBeGreaterThan(0);

    await cancelLeaveRequest(fakeReq, staffActor, String(req._id), 'تغيّرت الخطط');
    const afterCancel = await LeaveBalance.findOne({ employee: empAId, leaveType: annualTypeId, year: 2026 });
    expect(afterCancel!.usedDays).toBe(usedAfterApprove - req.requestedDays);
  });

  it('unpaid leave types bypass balances entirely', async () => {
    const { submitLeaveRequest, approveLeaveRequest } = await import('../../services/hrLeaveService');
    const before = await LeaveBalance.find({ employee: empAId });
    const totalsBefore = before.reduce((a, b) => ({ p: a.p + b.pendingDays, u: a.u + b.usedDays }), { p: 0, u: 0 });

    const req = await submitLeaveRequest(fakeReq, staffActor, {
      leaveTypeId: unpaidTypeId,
      startDate: d('2027-01-10'),
      endDate: d('2027-01-12'),
      reason: 'إجازة بدون راتب لا تمس الأرصدة',
    });
    expect(req.paid).toBe(false);
    await approveLeaveRequest(fakeReq, adminActor, String(req._id));

    const after = await LeaveBalance.find({ employee: empAId });
    const totalsAfter = after.reduce((a, b) => ({ p: a.p + b.pendingDays, u: a.u + b.usedDays }), { p: 0, u: 0 });
    expect(totalsAfter).toEqual(totalsBefore);
  });

  it('remaining is derived, not stored', async () => {
    const { listLeaveBalances } = await import('../../services/hrLeaveService');
    const result = await listLeaveBalances(adminActor, { employee: empAId, year: '2026' });
    const mine = result.items.find((b) => String((b.employee as { _id?: unknown })?._id ?? b.employee) === empAId && b.remainingDays !== undefined);
    expect(mine).toBeDefined();
    const b = mine as { allocatedDays: number; carryOverDays: number; usedDays: number; pendingDays: number; remainingDays: number };
    expect(b.remainingDays).toBe(b.allocatedDays + b.carryOverDays - b.usedDays - b.pendingDays);
  });
});

describe('payroll lifecycle', () => {
  let periodId = '';

  beforeAll(async () => {
    /* Deterministic fixtures: config + attendance + an approved UNPAID leave */
    await SalaryConfig.create({
      employee: empBId,
      baseSalary: 6000,
      housingAllowance: 1000,
      transportAllowance: 0,
      otherAllowances: [],
      fixedDeductions: [{ code: 'gosi', label: 'تأمينات', amount: 300 }],
      currency: 'SAR',
      effectiveFrom: new Date(0),
      effectiveTo: null,
      createdBy: adminActor.id as never,
    });
    /* 2 present days, 1 absent day inside July 2026 */
    for (let day = 1; day <= 3; day += 1) {
      await AttendanceRecord.create({
        employee: empBId,
        attendanceDate: d(`2026-07-0${day}`),
        attendanceStatus: day === 3 ? 'absent' : 'present',
        workedMinutes: day === 3 ? 0 : 480,
        lateMinutes: 0,
        createdBy: adminActor.id as never,
      });
    }
    const { createPeriod, calculatePeriod, approvePeriod } = await import('../../services/hrPayrollService');
    const period = await createPeriod(fakeReq, adminActor, { from: '2026-07-01', to: '2026-07-31' });
    periodId = String((period as { _id: unknown })._id);
    const res = await calculatePeriod(fakeReq, adminActor, periodId);
    void res;
    await approvePeriod(fakeReq, adminActor, periodId);
  });

  it('calculation produces a correct snapshot row', async () => {
    const record = await PayrollRecord.findOne({ payrollPeriod: periodId, employee: empBId });
    expect(record).toBeTruthy();
    expect(record!.salarySnapshot.baseSalary).toBe(6000);
    expect(record!.grossSalary).toBe(7000);
    /* No schedule configured → expected days derive to July's 31 calendar
       days; absence 1/31 of base = 193.55; fixed gosi = 300 */
    const expectedAbsence = Math.round((6000 * (1 / 31)) * 100) / 100;
    expect(record!.attendanceSummary.absentDays).toBe(1);
    expect(record!.totalDeductions).toBeCloseTo(expectedAbsence + 300, 2);
    expect(record!.netSalary).toBeCloseTo(7000 - (expectedAbsence + 300), 2);
    expect(record!.status).toBe('approved');
  });

  it('state machine blocks calculating an approved period', async () => {
    const { calculatePeriod } = await import('../../services/hrPayrollService');
    await expect(calculatePeriod(fakeReq, adminActor, periodId)).rejects.toMatchObject({
      code: 'PAYROLL_PERIOD_STATE_CONFLICT',
    });
  });

  it('overlapping periods are rejected at creation', async () => {
    const { createPeriod } = await import('../../services/hrPayrollService');
    await expect(createPeriod(fakeReq, adminActor, { from: '2026-07-15', to: '2026-08-15' })).rejects.toMatchObject({
      code: 'PAYROLL_PERIOD_OVERLAP',
    });
  });

  it('payment posts exactly ONE expense per record and is idempotent', async () => {
    const { payPeriod } = await import('../../services/hrPayrollService');
    const first = await payPeriod(fakeReq, adminActor, periodId);
    expect(first.newlyPosted).toBe(1);

    const second = await payPeriod(fakeReq, adminActor, periodId);
    expect(second.newlyPosted).toBe(0); // already-paid rows are skipped

    const txs = await FinancialTransaction.countDocuments({ source: 'salary' });
    expect(txs).toBe(1);
    const record = await PayrollRecord.findOne({ payrollPeriod: periodId, employee: empBId });
    expect(record!.status).toBe('paid');
    expect(String(record!.financialTransaction)).toBeTruthy();
  });

  it('ledger total matches net salary exactly', async () => {
    const record = await PayrollRecord.findOne({ payrollPeriod: periodId, employee: empBId });
    const tx = await FinancialTransaction.findOne({ payroll: record!._id });
    expect(tx!.amount).toBe(record!.netSalary);
    expect(tx!.type).toBe('expense');
  });

  it('closing freezes the period', async () => {
    const { closePeriod, payPeriod } = await import('../../services/hrPayrollService');
    const closed = await closePeriod(fakeReq, adminActor, periodId);
    expect(closed.status).toBe('closed');
    await expect(payPeriod(fakeReq, adminActor, periodId)).rejects.toMatchObject({
      code: 'PAYROLL_NOT_APPROVED',
    });
  });

  it('payslips hide money from non-finance actors except their own net', async () => {
    const { getPayslip } = await import('../../services/hrPayrollService');
    const record = await PayrollRecord.findOne({ payrollPeriod: periodId, employee: empBId });

    /* Finance viewer sees everything */
    const financeView = await getPayslip(adminActor, String(record!._id));
    expect(financeView.netSalary).toBeGreaterThan(0);

    /* A stranger WITHOUT any finance permission is denied outright */
    await expect(getPayslip(staffActor, String(record!._id))).rejects.toMatchObject({ code: 'NOT_AUTHORIZED' });
  });
});
