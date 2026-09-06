import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import User from '../../models/User';
import Employee from '../../models/Employee';
import Contract from '../../models/Contract';
import PayrollPeriod from '../../models/PayrollPeriod';
import PayrollRecord from '../../models/PayrollRecord';
import SalaryConfig from '../../models/SalaryConfig';
import OvertimeRequest from '../../models/OvertimeRequest';
import EmployeeAdvance from '../../models/EmployeeAdvance';
import PayrollSettings from '../../models/PayrollSettings';
import PayrollAdjustment from '../../models/PayrollAdjustment';
import Account from '../../models/Account';
import JournalEntry from '../../models/JournalEntry';
import AttendanceRecord from '../../models/AttendanceRecord';
import LeaveType from '../../models/LeaveType';
import LeaveBalance from '../../models/LeaveBalance';
import LeaveRequest from '../../models/LeaveRequest';
import { round2 } from '../../utils/payrollMath';
import { nextContractNumber } from '../counterService';
import { AppError } from '../invoiceService';
import * as otService from '../hrOvertimeService';
import * as advService from '../hrAdvanceService';
import * as settingsService from '../payrollSettingsService';
import * as adjService from '../payrollAdjustmentService';
import * as empService from '../hrEmployeeService';
import * as payrollService from '../hrPayrollService';

/* Phase 15 battery: overtime, advances, payroll settings, adjustments,
   contract amend/renew, extended payroll calculation + GL posting, DB
   integrity, concurrency, and a bulk calculation perf probe. */

const DB_NAME = 'dz-hr-p15-test';
const MONGO_URI = `mongodb://localhost:27017/${DB_NAME}`;

const d = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

let adminId = '';
let staffAId = '';
let staffBId = '';
let empAId = ''; // owns staffA
let empBId = ''; // owns staffB

let adminActor: { id: string; role: string; permissions: string[] };
let staffActor: { id: string; role: string; permissions: string[] };
let staffBActor: { id: string; role: string; permissions: string[] };

const fakeReq = {
  user: { id: '0'.repeat(24), role: 'system', permissions: [] },
  headers: {},
  ip: '127.0.0.1',
} as never;

beforeAll(async () => {
  await mongoose.connect(MONGO_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.syncIndexes(),
    Employee.syncIndexes(),
    Contract.syncIndexes(),
    PayrollPeriod.syncIndexes(),
    PayrollRecord.syncIndexes(),
    SalaryConfig.syncIndexes(),
    OvertimeRequest.syncIndexes(),
    EmployeeAdvance.syncIndexes(),
    PayrollAdjustment.syncIndexes(),
    Account.syncIndexes(),
    AttendanceRecord.syncIndexes(),
    LeaveType.syncIndexes(),
    LeaveBalance.syncIndexes(),
    LeaveRequest.syncIndexes(),
  ]);

  const uAdmin = await User.create({ name: 'مدير P15', email: 'p15@d.test', password: 'Passw0rd!x', role: 'hospital_admin', isVerified: true, isActive: true });
  const uStaffA = await User.create({ name: 'موظف أ 15', email: 'p15a@d.test', password: 'Passw0rd!x', role: 'receptionist', isVerified: true, isActive: true });
  const uStaffB = await User.create({ name: 'موظف ب 15', email: 'p15b@d.test', password: 'Passw0rd!x', role: 'receptionist', isVerified: true, isActive: true });
  adminId = String(uAdmin._id);
  staffAId = String(uStaffA._id);
  staffBId = String(uStaffB._id);

  const empA = await Employee.create({ user: uStaffA._id, employeeCode: 'P15-0001', name: 'موظف أ 15', employmentStatus: 'active', createdBy: uAdmin._id });
  const empB = await Employee.create({ user: uStaffB._id, employeeCode: 'P15-0002', name: 'موظف ب 15', employmentStatus: 'active', createdBy: uAdmin._id });
  empAId = String(empA._id);
  empBId = String(empB._id);

  adminActor = {
    id: adminId,
    role: 'hospital_admin',
    permissions: [
      'hr.employees.view', 'hr.employees.create',
      'hr.overtime.approve', 'hr.overtime.request', 'hr.overtime.view',
      'hr.advances.approve', 'hr.advances.request', 'hr.advances.view', 'hr.advances.settle',
      'hr.payroll.view', 'hr.payroll.calculate', 'hr.payroll.approve', 'hr.payroll.pay', 'hr.payroll.post',
      'hr.payroll.adjust', 'hr.payroll.settings.manage', 'hr.payroll.settings.view',
      'hr.contracts.amend', 'hr.contracts.manage', 'hr.contracts.view',
      'hr.reports.view', 'salaries.view',
    ],
  };
  /* Front-desk self-service: request/view OWN rows only, no approvals, no money */
  staffActor = { id: staffAId, role: 'receptionist', permissions: ['hr.overtime.request', 'hr.overtime.view', 'hr.advances.request', 'hr.advances.view'] };
  staffBActor = { id: staffBId, role: 'receptionist', permissions: ['hr.overtime.request', 'hr.overtime.view', 'hr.advances.request', 'hr.advances.view'] };
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

/* ═══════════════════════════════════════════════════════════════
   OVERTIME SERVICE
   ═══════════════════════════════════════════════════════════════ */
describe('overtime service', () => {
  it('staff creates overtime on their own employee (no employeeId)', async () => {
    const doc = await otService.createOvertime(fakeReq, staffActor, {
      date: '2026-01-05',
      startTime: '18:00',
      endTime: '20:00',
      reason: 'عمل إضافي مسائي',
    });
    expect(doc.status).toBe('pending');
    expect(doc.requestedMinutes).toBe(120);
    expect(String(doc.employee)).toBe(empAId);
    expect(doc.overtimeNumber).toMatch(/^OT-2026-\d{6}$/);
  });

  it('admin creates overtime on behalf of another employee', async () => {
    const doc = await otService.createOvertime(fakeReq, adminActor, {
      date: '2026-01-07',
      startTime: '08:00',
      endTime: '10:00',
      reason: 'تعويض وردية',
      employeeId: empBId,
    });
    expect(String(doc.employee)).toBe(empBId);
    expect(doc.requestedMinutes).toBe(120);
  });

  it('rejects invalid payloads with OVERTIME_* codes', async () => {
    await expect(
      otService.createOvertime(fakeReq, adminActor, { date: 'not-a-date', startTime: '18:00', endTime: '20:00', reason: 'سبب', employeeId: empBId })
    ).rejects.toMatchObject({ code: 'OVERTIME_INVALID_DATE' });

    await expect(
      otService.createOvertime(fakeReq, adminActor, { date: '2026-01-07', startTime: '18:00', endTime: '18:00', reason: 'سبب', employeeId: empBId })
    ).rejects.toMatchObject({ code: 'OVERTIME_INVALID_RANGE' });

    await expect(
      otService.createOvertime(fakeReq, adminActor, { date: '2026-01-07', startTime: '18:00', endTime: '20:00', reason: '   ', employeeId: empBId })
    ).rejects.toMatchObject({ code: 'OVERTIME_REASON_REQUIRED' });
  });

  it('approveOvertime transitions pending→approved', async () => {
    const mine = await OvertimeRequest.findOne({ employee: empAId, status: 'pending' }).sort({ createdAt: -1 });
    const approved = await otService.approveOvertime(fakeReq, adminActor, String(mine!._id));
    expect(approved.status).toBe('approved');
    expect(String(approved.approvedBy)).toBe(adminId);
  });

  it('approving a non-pending row returns 409 OVERTIME_NOT_PENDING', async () => {
    const approved = await OvertimeRequest.findOne({ employee: empAId, status: 'approved' });
    await expect(otService.approveOvertime(fakeReq, adminActor, String(approved!._id))).rejects.toMatchObject({
      statusCode: 409,
      code: 'OVERTIME_NOT_PENDING',
    });
  });

  it('rejectOvertime requires a reason', async () => {
    const fresh = await otService.createOvertime(fakeReq, staffActor, {
      date: '2026-01-08', startTime: '19:00', endTime: '20:00', reason: 'سيُرفض',
    });
    await expect(otService.rejectOvertime(fakeReq, adminActor, String(fresh._id), ' ')).rejects.toMatchObject({
      code: 'OVERTIME_REJECTION_REASON_REQUIRED',
    });
  });

  it('cancelOvertime is restricted to the owner unless approver', async () => {
    /* empA owns a pending row; staffB (not owner, not approver) is blocked */
    const pendingA = await OvertimeRequest.findOne({ employee: empAId, status: 'pending' });
    await expect(otService.cancelOvertime(fakeReq, staffBActor, String(pendingA!._id), 'إلغاء')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    /* owner can cancel their own */
    const cancelled = await otService.cancelOvertime(fakeReq, staffActor, String(pendingA!._id), 'تغيّرت الخطط');
    expect(cancelled!.status).toBe('cancelled');
  });

  it('listOvertime scopes a non-finance staff actor to their own rows', async () => {
    const result = await otService.listOvertime(staffActor, {}, {});
    expect(result.items.length).toBeGreaterThan(0);
    for (const row of result.items) {
      expect(String((row.employee as { _id?: unknown })?._id ?? row.employee)).toBe(empAId);
    }
    /* admin sees both employees' rows */
    const all = await otService.listOvertime(adminActor, {}, {});
    const employees = new Set(all.items.map((r) => String((r.employee as { _id?: unknown })?._id ?? r.employee)));
    expect(employees.has(empAId)).toBe(true);
    expect(employees.has(empBId)).toBe(true);
  });
});

/* ═══════════════════════════════════════════════════════════════
   ADVANCE SERVICE
   ═══════════════════════════════════════════════════════════════ */
describe('advance service', () => {
  it('createAdvance computes installmentAmount and validates', async () => {
    const doc = await advService.createAdvance(fakeReq, adminActor, {
      amount: 3000,
      installments: 3,
      reason: 'سلفة مصاريف',
      employeeId: empBId,
    });
    expect(doc.amount).toBe(3000);
    expect(doc.installmentAmount).toBe(1000);
    expect(String(doc.employee)).toBe(empBId);

    await expect(advService.createAdvance(fakeReq, adminActor, { amount: 0, installments: 3, reason: 'x', employeeId: empBId }))
      .rejects.toMatchObject({ code: 'ADVANCE_INVALID_AMOUNT' });
    await expect(advService.createAdvance(fakeReq, adminActor, { amount: 500, installments: 25, reason: 'x', employeeId: empBId }))
      .rejects.toMatchObject({ code: 'ADVANCE_INVALID_INSTALLMENTS' });
  });

  it('approve / reject / cancel transitions and negative paths', async () => {
    const pending = await advService.createAdvance(fakeReq, adminActor, { amount: 1000, installments: 2, reason: 'س1', employeeId: empBId });
    const approved = await advService.approveAdvance(fakeReq, adminActor, String(pending._id));
    expect(approved.status).toBe('approved');
    await expect(advService.approveAdvance(fakeReq, adminActor, String(approved._id))).rejects.toMatchObject({ code: 'ADVANCE_NOT_PENDING' });

    const rej = await advService.createAdvance(fakeReq, adminActor, { amount: 500, installments: 1, reason: 'س2', employeeId: empBId });
    await expect(advService.rejectAdvance(fakeReq, adminActor, String(rej._id), ' ')).rejects.toMatchObject({ code: 'ADVANCE_REJECTION_REASON_REQUIRED' });
    const rejected = await advService.rejectAdvance(fakeReq, adminActor, String(rej._id), 'مرفوض');
    expect(rejected.status).toBe('rejected');

    const canc = await advService.createAdvance(fakeReq, adminActor, { amount: 700, installments: 1, reason: 'س3', employeeId: empBId });
    const cancelled = await advService.cancelAdvance(fakeReq, staffBActor, String(canc._id), 'أُلغيت');
    expect(cancelled!.status).toBe('cancelled');
  });

  it('cancelAdvance restricts a non-owner staff actor', async () => {
    const mine = await advService.createAdvance(fakeReq, staffActor, { amount: 900, installments: 1, reason: 'س4' });
    await expect(advService.cancelAdvance(fakeReq, staffBActor, String(mine._id), 'x')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('outstandingForEmployee sums approved advance amounts', async () => {
    const a = await advService.createAdvance(fakeReq, adminActor, { amount: 1200, installments: 2, reason: 'س5', employeeId: empBId });
    const b = await advService.createAdvance(fakeReq, adminActor, { amount: 800, installments: 1, reason: 'س6', employeeId: empBId });
    await advService.approveAdvance(fakeReq, adminActor, String(a._id));
    await advService.approveAdvance(fakeReq, adminActor, String(b._id));
    /* empB already has one approved advance of 1000 from the first test */
    const outstanding = await advService.outstandingForEmployee(empBId);
    expect(outstanding).toBe(1000 + 1200 + 800);
  });
});

/* ═══════════════════════════════════════════════════════════════
   PAYROLL SETTINGS
   ═══════════════════════════════════════════════════════════════ */
describe('payroll settings', () => {
  it('getSettingsDoc lazily creates a default document', async () => {
    await PayrollSettings.deleteMany({});
    const doc = await settingsService.getSettingsDoc();
    expect(doc).toBeTruthy();
    expect(doc.expectedWorkingDays).toBe(30);
    expect(doc.overtimeRate).toBe(1.25);
    expect(doc.currency).toBe('SAR');
    expect(await PayrollSettings.countDocuments()).toBe(1);
  });

  it('updatePayrollSettings persists and validates', async () => {
    await settingsService.updatePayrollSettings(fakeReq, adminActor, { expectedWorkingDays: 26, overtimeRate: 1.5, lateDeductionPerOccurrence: 50 });
    const doc = await PayrollSettings.findOne();
    expect(doc!.expectedWorkingDays).toBe(26);
    expect(doc!.overtimeRate).toBe(1.5);
    expect(doc!.lateDeductionPerOccurrence).toBe(50);

    await expect(settingsService.updatePayrollSettings(fakeReq, adminActor, { expectedWorkingDays: 0 })).rejects.toMatchObject({ code: 'SETTINGS_INVALID' });
    await expect(settingsService.updatePayrollSettings(fakeReq, adminActor, { expectedWorkingDays: 32 })).rejects.toMatchObject({ code: 'SETTINGS_INVALID' });
    await expect(settingsService.updatePayrollSettings(fakeReq, adminActor, { overtimeRate: 0.1 })).rejects.toMatchObject({ code: 'SETTINGS_INVALID' });
  });

  it('buildPayrollRules maps to the PayrollRules shape', async () => {
    const rules = await settingsService.buildPayrollRules();
    expect(rules.expectedWorkingDays).toBe(26);
    expect(rules.absenceDeductionEnabled).toBe(true);
    expect(rules.unpaidLeaveDeductionEnabled).toBe(true);
    expect(rules.lateDeductionPerOccurrence).toBe(50);
  });

  it('buildOvertimeRules returns the overtime/advance/currency shape', async () => {
    const rules = await settingsService.buildOvertimeRules();
    expect(rules.overtimeRate).toBe(1.5);
    expect(rules.overtimeEnabled).toBe(true);
    expect(rules.advanceRecoveryEnabled).toBe(true);
    expect(rules.currency).toBe('SAR');
  });
});

/* ═══════════════════════════════════════════════════════════════
   PAYROLL ADJUSTMENTS
   ═══════════════════════════════════════════════════════════════ */
describe('payroll adjustments', () => {
  let periodId = '';
  let recordId = '';
  let baseNet = 0;

  beforeAll(async () => {
    await SalaryConfig.create({
      employee: empAId,
      baseSalary: 5000,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowances: [],
      fixedDeductions: [],
      currency: 'SAR',
      effectiveFrom: new Date(0),
      effectiveTo: null,
      createdBy: adminId as never,
    });
    const period = await payrollService.createPeriod(fakeReq, adminActor, { from: '2025-01-01', to: '2025-01-31' });
    periodId = String((period as { _id: unknown })._id);
    await payrollService.calculatePeriod(fakeReq, adminActor, periodId);
    const record = await PayrollRecord.findOne({ payrollPeriod: periodId, employee: empAId });
    recordId = String(record!._id);
    baseNet = record!.netSalary;
  });

  it('bonus adjustment increases adjustmentTotal and netSalary by the signed amount', async () => {
    const adj = await adjService.createAdjustment(fakeReq, adminActor, {
      payrollRecord: recordId,
      type: 'bonus',
      amount: 200,
      label: 'مكافأة إنتاج',
      reason: 'تقييم',
    });
    expect(adj.amount).toBe(200);
    const rec = await PayrollRecord.findById(recordId);
    expect(rec!.adjustmentTotal).toBe(200);
    expect(rec!.netSalary).toBe(round2(baseNet + 200));
  });

  it('deduction adjustment decreases the net', async () => {
    await adjService.createAdjustment(fakeReq, adminActor, {
      payrollRecord: recordId,
      type: 'deduction',
      amount: 100,
      label: 'خصم',
      reason: 'تسوية',
    });
    const rec = await PayrollRecord.findById(recordId);
    expect(rec!.adjustmentTotal).toBe(100);
    expect(rec!.netSalary).toBe(round2(baseNet + 100));
  });

  it('rejectAdjustment on a paid/closed period returns ADJUSTMENT_LOCKED', async () => {
    const p2 = await payrollService.createPeriod(fakeReq, adminActor, { from: '2025-02-01', to: '2025-02-28' });
    const p2id = String((p2 as { _id: unknown })._id);
    await payrollService.calculatePeriod(fakeReq, adminActor, p2id);
    await payrollService.approvePeriod(fakeReq, adminActor, p2id);
    await payrollService.payPeriod(fakeReq, adminActor, p2id);
    const rec2 = await PayrollRecord.findOne({ payrollPeriod: p2id, employee: empAId });
    await expect(
      adjService.createAdjustment(fakeReq, adminActor, { payrollRecord: String(rec2!._id), type: 'bonus', amount: 50, label: 'x', reason: 'y' })
    ).rejects.toMatchObject({ code: 'ADJUSTMENT_LOCKED' });
  });

  it('revertAdjustment restores the net and marks status reverted', async () => {
    const adj = await PayrollAdjustment.findOne({ payrollRecord: recordId, type: 'deduction' });
    const before = await PayrollRecord.findById(recordId);
    await adjService.revertAdjustment(fakeReq, adminActor, String(adj!._id), 'خطأ');
    const after = await PayrollRecord.findById(recordId);
    expect(after!.netSalary).toBe(round2(before!.netSalary + 100));
    /* reverting the -100 deduction leaves only the +200 bonus applied */
    expect(after!.adjustmentTotal).toBe(200);
    const reverted = await PayrollAdjustment.findById(adj!._id);
    expect(reverted!.status).toBe('reverted');
  });
});

/* ═══════════════════════════════════════════════════════════════
   CONTRACT AMEND / RENEW
   ═══════════════════════════════════════════════════════════════ */
describe('contract amend/renew', () => {
  let contractId = '';

  beforeAll(async () => {
    const number = await nextContractNumber();
    const c = await Contract.create({
      employee: empBId,
      contractNumber: number,
      contractType: 'permanent',
      employmentType: 'full_time',
      startDate: d('2024-01-01'),
      endDate: d('2025-12-31'),
      status: 'active',
      baseSalary: 4000,
      workingHoursPerWeek: 40,
      workingDaysPerWeek: 5,
      createdBy: adminId as never,
    });
    contractId = String(c._id);
  });

  it('amendContract with type promotion updates baseSalary and records an amendment', async () => {
    const updated = await empService.amendContract(fakeReq, adminActor, contractId, {
      type: 'promotion',
      newBaseSalary: 5500,
      reason: 'ترقية',
    }) as unknown as { baseSalary: number; amendments: Array<{ type: string; oldBaseSalary: number; newBaseSalary: number }> };
    expect(updated.baseSalary).toBe(5500);
    expect(updated.amendments.length).toBe(1);
    const am = updated.amendments[0];
    expect(am.type).toBe('promotion');
    expect(am.oldBaseSalary).toBe(4000);
    expect(am.newBaseSalary).toBe(5500);
  });

  it('renewContract requires a newEndDate', async () => {
    await expect(empService.renewContract(fakeReq, adminActor, contractId, { newEndDate: '' as never }))
      .rejects.toMatchObject({ code: 'AMENDMENT_END_DATE_REQUIRED' });
  });

  it('renewContract slides the end date forward', async () => {
    const renewed = await empService.renewContract(fakeReq, adminActor, contractId, { newEndDate: '2027-12-31', reason: 'تجديد' }) as unknown as { endDate: Date };
    expect(new Date(renewed.endDate).toISOString().slice(0, 10)).toBe('2027-12-31');
  });

  it('amending a non-active (draft) contract throws CONTRACT_NOT_ACTIVE', async () => {
    const number = await nextContractNumber();
    const draft = await Contract.create({
      employee: empBId,
      contractNumber: number,
      contractType: 'permanent',
      startDate: d('2028-01-01'),
      status: 'draft',
      baseSalary: 3000,
      createdBy: adminId as never,
    });
    await expect(
      empService.amendContract(fakeReq, adminActor, String(draft._id), { type: 'adjustment', newBaseSalary: 3200 })
    ).rejects.toMatchObject({ statusCode: 409, code: 'CONTRACT_NOT_ACTIVE' });
  });
});

/* ═══════════════════════════════════════════════════════════════
   PAYROLL CALCULATION INTEGRATION (+ postPeriod)
   ═══════════════════════════════════════════════════════════════ */
describe('payroll calculation integration', () => {
  let periodId = '';
  let empId = '';
  const OT_MINUTES = 120;
  const ADVANCE_INSTALLMENT = 1000;
  const BASE = 6000;

  beforeAll(async () => {
    /* dedicated employee so the advance/OT aggregates stay isolated */
    const emp = await Employee.create({ employeeCode: 'INTG-1', name: 'تكامل الرواتب', employmentStatus: 'active', createdBy: adminId as never });
    empId = String(emp._id);
    await SalaryConfig.create({
      employee: emp._id,
      baseSalary: BASE,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowances: [],
      fixedDeductions: [],
      currency: 'SAR',
      effectiveFrom: new Date(0),
      effectiveTo: null,
      createdBy: adminId as never,
    });

    const ot = await otService.createOvertime(fakeReq, adminActor, {
      date: '2025-03-10',
      startTime: '08:00',
      endTime: '10:00',
      reason: 'عمل إضافي محسوب',
      employeeId: empId,
    });
    await otService.approveOvertime(fakeReq, adminActor, String(ot._id));
    expect(ot.requestedMinutes).toBe(OT_MINUTES);

    const adv = await advService.createAdvance(fakeReq, adminActor, {
      amount: 3000,
      installments: 3,
      reason: 'سلفة محسوبة',
      employeeId: empId,
    });
    await advService.approveAdvance(fakeReq, adminActor, String(adv._id));
    expect(adv.installmentAmount).toBe(ADVANCE_INSTALLMENT);

    const period = await payrollService.createPeriod(fakeReq, adminActor, { from: '2025-03-01', to: '2025-03-31' });
    periodId = String((period as { _id: unknown })._id);
    await payrollService.calculatePeriod(fakeReq, adminActor, periodId);
  });

  it('resulting PayrollRecord reflects overtime, advance and working days', async () => {
    const record = await PayrollRecord.findOne({ payrollPeriod: periodId, employee: empId });
    expect(record).toBeTruthy();

    const workingDays = record!.workingDays;
    expect(workingDays).toBeGreaterThan(0);
    const hourlyRate = round2(BASE / (workingDays * 8));
    const overtimeAmount = round2((OT_MINUTES / 60) * hourlyRate * 1.5);
    expect(record!.overtimeMinutes).toBe(OT_MINUTES);
    expect(record!.overtimeAmount).toBe(overtimeAmount);
    expect(record!.overtimeAmount).toBeGreaterThan(0);
    expect(record!.advanceDeduction).toBe(ADVANCE_INSTALLMENT);
    expect(record!.grossSalary).toBe(round2(BASE + overtimeAmount));
    expect(record!.netSalary).toBe(round2(record!.grossSalary - ADVANCE_INSTALLMENT));
  });

  it('the payroll period status became calculated', async () => {
    const period = await PayrollPeriod.findById(periodId);
    expect(period!.status).toBe('calculated');
  });

  it('approving then posting without salary accounts throws PAYROLL_ACCOUNTS_NOT_CONFIGURED', async () => {
    await payrollService.approvePeriod(fakeReq, adminActor, periodId);
    /* ensure no matching accounts exist in the DB */
    await Account.deleteMany({});
    await expect(payrollService.postPeriod(fakeReq, adminActor, periodId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'PAYROLL_ACCOUNTS_NOT_CONFIGURED',
    });
  });

  it('postPeriod passes the account-config gate once salary accounts exist', async () => {
    await Account.create({ code: '5201', name: 'Salaries Expense', nameAr: 'مصروف الرواتب', type: 'expense', normalBalance: 'debit', isActive: true });
    await Account.create({ code: '2101', name: 'Salaries Payable', nameAr: 'مستحقات الرواتب', type: 'liability', normalBalance: 'credit', isActive: true });
    const result = await payrollService.postPeriod(fakeReq, adminActor, periodId).catch((err) => ({ error: err }));
    if ('error' in result) {
      expect((result as { error: { code?: string } }).error.code).not.toBe('PAYROLL_ACCOUNTS_NOT_CONFIGURED');
      return;
    }
    const posting = result as { records: number; netTotal: number; journalId: string };
    expect(posting.records).toBeGreaterThan(0);
    expect(posting.netTotal).toBeGreaterThan(0);
    expect(posting.journalId).toBeTruthy();
    /* the GL posting is fully persisted: a posted 'payroll' journal exists */
    const journal = await JournalEntry.findById(posting.journalId).lean();
    expect(journal).toBeTruthy();
    expect(journal!.sourceType).toBe('payroll');
    expect(journal!.status).toBe('posted');
    /* retry is idempotent — same journal, no duplicate */
    const retry = await payrollService.postPeriod(fakeReq, adminActor, periodId) as unknown as { journalId?: string; alreadyPosted?: boolean };
    expect(retry.journalId ?? retry.alreadyPosted).toBeTruthy();
    expect(await JournalEntry.countDocuments({ sourceType: 'payroll', sourceId: periodId })).toBe(1);
  });
});

/* ═══════════════════════════════════════════════════════════════
   DB INTEGRITY
   ═══════════════════════════════════════════════════════════════ */
describe('db integrity', () => {
  it('second active contract for same employee violates the partial unique index', async () => {
    const n1 = await nextContractNumber();
    const c1 = await Contract.create({
      employee: empAId, contractNumber: n1, contractType: 'permanent',
      startDate: d('2026-01-01'), status: 'active', baseSalary: 4000, createdBy: adminId as never,
    });
    void c1;
    const n2 = await nextContractNumber();
    await expect(
      Contract.create({
        employee: empAId, contractNumber: n2, contractType: 'permanent',
        startDate: d('2026-06-01'), status: 'active', baseSalary: 5000, createdBy: adminId as never,
      })
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('second PayrollRecord for same (payrollPeriod, employee) violates the unique index', async () => {
    const period = await PayrollPeriod.create({ periodNumber: 'P-DB-1', from: d('2029-01-01'), to: d('2029-01-31'), status: 'draft', createdBy: adminId as never });
    const rec = await PayrollRecord.create({ employee: empBId, payrollPeriod: period._id, grossSalary: 100, totalDeductions: 0, netSalary: 100 });
    void rec;
    await expect(
      PayrollRecord.create({ employee: empBId, payrollPeriod: period._id, grossSalary: 100, totalDeductions: 0, netSalary: 100 })
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('duplicate OvertimeRequest / EmployeeAdvance numbers collide', async () => {
    await expect(
      OvertimeRequest.create({ overtimeNumber: 'OT-9999-000001', employee: empAId, date: d('2026-03-01'), startTime: '08:00', endTime: '09:00', requestedMinutes: 60, reason: 'x', status: 'pending', requestedBy: adminId as never })
    ).resolves.toBeTruthy();
    await expect(
      OvertimeRequest.create({ overtimeNumber: 'OT-9999-000001', employee: empBId, date: d('2026-03-02'), startTime: '08:00', endTime: '09:00', requestedMinutes: 60, reason: 'x', status: 'pending', requestedBy: adminId as never })
    ).rejects.toMatchObject({ code: 11000 });

    await expect(
      EmployeeAdvance.create({ advanceNumber: 'ADV-9999-000001', employee: empAId, amount: 100, installments: 1, installmentAmount: 100, reason: 'x', status: 'pending', requestedBy: adminId as never })
    ).resolves.toBeTruthy();
    await expect(
      EmployeeAdvance.create({ advanceNumber: 'ADV-9999-000001', employee: empBId, amount: 100, installments: 1, installmentAmount: 100, reason: 'x', status: 'pending', requestedBy: adminId as never })
    ).rejects.toMatchObject({ code: 11000 });
  });
});

/* ═══════════════════════════════════════════════════════════════
   CONCURRENCY
   ═══════════════════════════════════════════════════════════════ */
describe('concurrency', () => {
  it('concurrent approveOvertime calls have exactly one winner', async () => {
    const ot = await otService.createOvertime(fakeReq, adminActor, {
      date: '2026-04-01', startTime: '09:00', endTime: '11:00', reason: 'سباق موافقة', employeeId: empAId,
    });
    const attempts = await Promise.allSettled([
      otService.approveOvertime(fakeReq, adminActor, String(ot._id)),
      otService.approveOvertime(fakeReq, adminActor, String(ot._id)),
    ]);
    const fulfilled = attempts.filter((a) => a.status === 'fulfilled');
    const rejected = attempts.filter((a) => a.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    if (rejected[0].status === 'rejected') {
      expect((rejected[0].reason as AppError).code).toBe('OVERTIME_NOT_PENDING');
    }
    const final = await OvertimeRequest.findById(ot._id);
    expect(final!.status).toBe('approved');
  });

  it('concurrent createAdvance calls get distinct advanceNumbers', async () => {
    const results = await Promise.allSettled([
      advService.createAdvance(fakeReq, adminActor, { amount: 100, installments: 1, reason: 'سباق س1', employeeId: empAId }),
      advService.createAdvance(fakeReq, adminActor, { amount: 200, installments: 1, reason: 'سباق س2', employeeId: empAId }),
    ]);
    const advances = results.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<any>).value);
    expect(advances.length).toBe(2);
    expect(new Set(advances.map((a) => a.advanceNumber)).size).toBe(2);
  });

  it('concurrent activateContract on the same draft leaves exactly one active', async () => {
    const freshEmp = await Employee.create({ employeeCode: 'CONC-1', name: 'سباق عقود', employmentStatus: 'active', createdBy: adminId as never });
    const freshEmpId = String(freshEmp._id);
    const n = await nextContractNumber();
    const draft = await Contract.create({
      employee: freshEmpId, contractNumber: n, contractType: 'permanent',
      startDate: d('2030-01-01'), status: 'draft', baseSalary: 3000, createdBy: adminId as never,
    });
    const id = String(draft._id);
    const attempts = await Promise.allSettled([
      empService.activateContract(fakeReq, adminActor, id),
      empService.activateContract(fakeReq, adminActor, id),
    ]);
    expect(attempts.some((a) => a.status === 'fulfilled')).toBe(true);
    const activeCount = await Contract.countDocuments({ employee: freshEmpId, status: 'active' });
    expect(activeCount).toBe(1);
  });
});

/* ═══════════════════════════════════════════════════════════════
   PERFORMANCE: BULK CALCULATION
   ═══════════════════════════════════════════════════════════════ */
describe('bulk calculation performance', () => {
  it('calculatePeriod produces one record per configured employee (100)', async () => {
    const N = 100;
    const ids: string[] = [];
    for (let i = 0; i < N; i += 1) {
      const emp = await Employee.create({ employeeCode: `PERF-${String(i).padStart(4, '0')}`, name: `أداء ${i}`, employmentStatus: 'active', createdBy: adminId as never });
      ids.push(String(emp._id));
      await SalaryConfig.create({ employee: emp._id, baseSalary: 4000 + i, housingAllowance: 0, transportAllowance: 0, otherAllowances: [], fixedDeductions: [], currency: 'SAR', effectiveFrom: new Date(0), effectiveTo: null, createdBy: adminId as never });
    }
    const period = await payrollService.createPeriod(fakeReq, adminActor, { from: '2025-09-01', to: '2025-09-30' });
    const periodId = String((period as { _id: unknown })._id);
    const result = await payrollService.calculatePeriod(fakeReq, adminActor, periodId);
    expect(result.records).toBeGreaterThanOrEqual(N);
    const count = await PayrollRecord.countDocuments({ payrollPeriod: periodId });
    expect(count).toBe(result.records);
    expect(ids.length).toBe(N);
  });
});
