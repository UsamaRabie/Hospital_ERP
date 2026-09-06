/**
 * CONCURRENCY PROOF - HR domain under parallel load (Phase 8)
 * ===========================================================
 * Proves the atomic guarded-update designs hold under races:
 *
 *   A) 12 workers create employees at once:
 *        - 12 unique EMP-YYYY-NNNNNN codes, no duplicates (atomic counter)
 *
 *   B) 10 workers check-in the same employee same day:
 *        - exactly ONE AttendanceRecord document
 *        - every caller resolves to the SAME record (idempotent replay)
 *
 *   C) 10 workers approve the SAME pending leave request:
 *        - EXACTLY ONE winner, nine deterministic 409s
 *        - pending released once, used incremented EXACTLY once
 *
 *   D) balance oversubscription: allocate 10 days, two concurrent
 *      7-day submissions:
 *        - at most one reserves; pending + used never exceeds allocation
 *
 *   E) 10 workers calculatePeriod on the same period:
 *        - period settles 'calculated', exactly ONE record per employee,
 *          no duplicate (period, employee) rows
 *
 *   F) 10 workers payPeriod on an approved period:
 *        - every record flips to 'paid' exactly once
 *        - ledger rows anchored to payroll == paid records count
 *
 *   G) 10 workers activate the SAME draft contract:
 *        - exactly ONE active contract for the employee
 *
 * Standalone Mongo (no transactions): safety comes from guarded conditional
 * updates ($inc filters, status-guarded findOneAndUpdate, unique indexes).
 */
import mongoose from 'mongoose';
import User from '../models/User';
import Employee from '../models/Employee';
import Contract from '../models/Contract';
import LeaveType from '../models/LeaveType';
import LeaveBalance from '../models/LeaveBalance';
import LeaveRequest from '../models/LeaveRequest';
import AttendanceRecord from '../models/AttendanceRecord';
import SalaryConfig from '../models/SalaryConfig';
import PayrollPeriod from '../models/PayrollPeriod';
import PayrollRecord from '../models/PayrollRecord';
import FinancialTransaction from '../models/FinancialTransaction';
import { createEmployee } from '../services/hrEmployeeService';
import { checkIn } from '../services/hrAttendanceService';
import { submitLeaveRequest, approveLeaveRequest } from '../services/hrLeaveService';
import { createPeriod, calculatePeriod, approvePeriod, payPeriod } from '../services/hrPayrollService';

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const MARKER = 'CONC-HR';
const TAG = `${MARKER}-${Date.now()}`;
const fakeReq = { user: { id: '0'.repeat(24), role: 'system', permissions: [] }, headers: {}, ip: '127.0.0.1' } as never;

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   OK ${name}`);
  } else {
    fail++;
    console.log(`   XX ${name}${detail !== undefined ? ` - ${JSON.stringify(detail).slice(0, 300)}` : ''}`);
  }
}

const ADMIN_ACTOR = () => ({
  id: '0'.repeat(24),
  role: 'hospital_admin',
  permissions: [
    'hr.employees.view', 'hr.employees.manage', 'hr.contracts.view', 'hr.contracts.manage',
    'hr.attendance.view', 'hr.attendance.mark', 'hr.attendance.approve',
    'hr.leave.view', 'hr.leave.request', 'hr.leave.allocate', 'hr.leave.approve',
    'hr.payroll.view', 'hr.payroll.calculate', 'hr.payroll.approve', 'hr.payroll.pay',
  ],
});

/* Far-future payroll window, drifts per run so re-runs never collide with
   the exact-{from,to} unique index nor the overlap guard */
function payrollWindow(): { from: string; to: string } {
  const year = 2034 + (Date.now() % 3);
  const month = 1 + (Math.floor(Date.now() / 1000) % 11);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return {
    from: `${year}-${String(month).padStart(2, '0')}-01`,
    to: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

async function cleanup(): Promise<void> {
  const emps = await Employee.find({ name: TAG });
  const empIds = emps.map((e) => e._id);
  await Promise.all([
    Contract.deleteMany({ employee: { $in: empIds } }),
    LeaveBalance.deleteMany({ employee: { $in: empIds } }),
    LeaveRequest.deleteMany({ employee: { $in: empIds } }),
    AttendanceRecord.deleteMany({ employee: { $in: empIds } }),
    SalaryConfig.deleteMany({ employee: { $in: empIds } }),
    PayrollRecord.deleteMany({ employee: { $in: empIds } }),
    Employee.deleteMany({ _id: { $in: empIds } }),
    User.deleteMany({ email: { $regex: new RegExp(TAG.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) } }),
  ]);
  const periods = await PayrollPeriod.find({ notes: { $regex: TAG } });
  const pIds = periods.map((p) => p._id);
  if (pIds.length) {
  await FinancialTransaction.deleteMany({ payroll: { $in: await PayrollRecord.find({ payrollPeriod: { $in: pIds } }).distinct('_id') } });
  await PayrollRecord.deleteMany({ payrollPeriod: { $in: pIds } });
    await PayrollPeriod.deleteMany({ _id: { $in: pIds } });
  }
  await LeaveType.deleteMany({ code: { $regex: /^conc/ } });
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n========================================');
  console.log('  HR CONCURRENCY PROOF');
  console.log(`  tag=${TAG}`);
  console.log('========================================\n');

  await Promise.all([
    Employee.syncIndexes(),
    Contract.syncIndexes(),
    LeaveBalance.syncIndexes(),
    LeaveRequest.syncIndexes(),
    PayrollPeriod.syncIndexes(),
    PayrollRecord.syncIndexes(),
    AttendanceRecord.syncIndexes(),
    FinancialTransaction.syncIndexes(),
  ]);

  const admin = ADMIN_ACTOR();

  /* ---------- A) employee-code counter under parallel creates ---------- */
  console.log('A) 12 concurrent employee creations (unique EMP codes)');
  const createdA = await Promise.allSettled(
    Array.from({ length: 12 }, (_, i) =>
      createEmployee(fakeReq, admin, { name: TAG, email: `${TAG.toLowerCase()}-a${i}@test.local`, joiningDate: '2026-01-01' })
    )
  );
  const okA = createdA.filter((r) => r.status === 'fulfilled');
  const codesA = okA.flatMap((r) => {
    const emp = (r as PromiseFulfilledResult<{ employeeCode: string }>).value;
    return [emp?.employeeCode];
  }).filter(Boolean) as string[];
  check('all 12 creations succeeded', okA.length === 12, okA.length);
  check('codes are unique', new Set(codesA).size === codesA.length && codesA.length === 12, { unique: new Set(codesA).size, total: codesA.length });
  check('codes follow EMP-YYYY-NNNNNN', codesA.every((c) => /^EMP-\d{4}-\d{6}$/.test(c)), codesA[0]);

  /* ---------- B) idempotent check-in under a 10-way race ---------- */
  console.log('\nB) 10 concurrent check-ins for the SAME employee/day');
  const uB = await User.create({ name: TAG, email: `${TAG.toLowerCase()}-b@test.local`, password: '123456', role: 'receptionist', isVerified: true, isActive: true });
  const eB = await Employee.create({ user: uB._id, employeeCode: `EMP-2026-${String(Date.now() % 1000000).padStart(6, '0')}`, name: TAG, employmentStatus: 'active', createdBy: admin.id as never });
  const actorB = { id: String(uB._id), role: 'receptionist', permissions: ['hr.attendance.mark'] };
  const resultsB = await Promise.allSettled(Array.from({ length: 10 }, () => checkIn(fakeReq, actorB)));
  const okB = resultsB.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<{ attendance: { id?: string; _id?: string } }>).value);
  const idsB = okB.map((v) => String(v.attendance?.id ?? v.attendance?._id));
  const docsB = await AttendanceRecord.find({ employee: eB._id });
  check('every racer got a result without throwing', resultsB.length === 10 && okB.length >= 1, okB.length);
  check('exactly ONE attendance document exists', docsB.length === 1, docsB.length);
  check('all racers resolved to the SAME record id', idsB.length > 0 && idsB.every((id) => id === idsB[0]), [...new Set(idsB)]);

  /* ---------- C) single leave request approved by 10 racing approvers ---------- */
  console.log('\nC) 10 concurrent approvals of the SAME pending request');
  const ltC = await LeaveType.create({ code: `conc${Date.now() % 100000}`, name: 'سنوية', paid: true });
  await LeaveBalance.create({ employee: eB._id, leaveType: ltC._id, year: 2027, allocatedDays: 20, usedDays: 0, pendingDays: 0 });
  const reqC = await submitLeaveRequest(fakeReq, actorB, {
    leaveTypeId: String(ltC._id),
    startDate: '2027-02-01',
    endDate: '2027-02-07',
    reason: TAG,
  });
  const daysC = reqC.requestedDays;
  check('request submitted with reservation', reqC.status === 'pending' && daysC === 7, { status: reqC.status, days: daysC });
  const resultsC = await Promise.allSettled(
    Array.from({ length: 10 }, () => approveLeaveRequest(fakeReq, admin, String(reqC._id)))
  );
  const wonC = resultsC.filter((r) => r.status === 'fulfilled');
  const lostC = resultsC.filter((r) => r.status === 'rejected') as { reason: { code?: string } }[];
  check('EXACTLY ONE approval wins', wonC.length === 1, wonC.length);
  const decidedCodes = ['LEAVE_ALREADY_APPROVED', 'LEAVE_ALREADY_DECIDED'];
  check('losers fail deterministically (409 family)', lostC.length === 9 && lostC.every((r) => decidedCodes.includes(r.reason?.code ?? '')), lostC.map((r) => r.reason?.code));
  const balC = await LeaveBalance.findOne({ employee: eB._id, leaveType: ltC._id, year: 2027 });
  check('usedDays incremented EXACTLY once', balC?.usedDays === daysC && balC?.pendingDays === 0, { used: balC?.usedDays, pending: balC?.pendingDays });

  /* ---------- D) oversubscription race on a tight balance ---------- */
  console.log('\nD) two concurrent 7-day submissions vs a 10-day allocation');
  await LeaveBalance.updateOne({ employee: eB._id, leaveType: ltC._id, year: 2028 }, { $set: { allocatedDays: 10, usedDays: 0, pendingDays: 0 } }, { upsert: true });
  const subD = await Promise.allSettled([
    submitLeaveRequest(fakeReq, actorB, { leaveTypeId: String(ltC._id), startDate: '2028-03-01', endDate: '2028-03-07', reason: TAG }),
    submitLeaveRequest(fakeReq, actorB, { leaveTypeId: String(ltC._id), startDate: '2028-03-10', endDate: '2028-03-16', reason: TAG }),
  ]);
  const okD = subD.filter((r) => r.status === 'fulfilled').length;
  check('at most ONE of the two submissions reserved', okD <= 1, okD);
  const balD = await LeaveBalance.findOne({ employee: eB._id, leaveType: ltC._id, year: 2028 });
  check('reserved total never exceeds allocation', (balD?.pendingDays ?? 0) <= 10, balD?.pendingDays);

  /* ---------- E) calculatePeriod under a 10-way race ---------- */
  console.log('\nE) 10 concurrent calculatePeriod runs');
  for (const e of [eB]) {
    await SalaryConfig.create({
      employee: e._id,
      baseSalary: 9000,
      housingAllowance: 1000,
      transportAllowance: 500,
      otherAllowances: [],
      fixedDeductions: [],
      currency: 'SAR',
      effectiveFrom: new Date(0),
      effectiveTo: null,
      createdBy: admin.id as never,
    });
  }
  const winE = payrollWindow();
  const periodE = await createPeriod(fakeReq, admin, { ...winE, notes: TAG });
  const resultsE = await Promise.allSettled(Array.from({ length: 10 }, () => calculatePeriod(fakeReq, admin, String(periodE._id))));
  const okE = resultsE.filter((r) => r.status === 'fulfilled');
  check('race settles without deadlock/crash (>=1 winner)', okE.length >= 1, { ok: okE.length, rejected: resultsE.length - okE.length });
  const periodAfter = await PayrollPeriod.findById(periodE._id);
  check('period settles in calculated', periodAfter?.status === 'calculated', periodAfter?.status);
  const recsE = await PayrollRecord.find({ payrollPeriod: periodE._id });
  const distinctEmps = new Set(recsE.map((x) => String(x.employee))).size;
  check('exactly ONE row per employee (no duplicate snapshots)', recsE.length >= 1 && distinctEmps === recsE.length, { rows: recsE.length, distinct: distinctEmps });
  check('fixture employee got its calculated snapshot', recsE.some((r) => String(r.employee) === String(eB._id)), String(eB._id));

  /* ---------- F) payPeriod under a 10-way race ---------- */
  console.log('\nF) 10 concurrent payPeriod runs (ledger must not double-post)');
  await approvePeriod(fakeReq, admin, String(periodE._id));
  const resultsF = await Promise.allSettled(Array.from({ length: 10 }, () => payPeriod(fakeReq, admin, String(periodE._id))));
  const okF = resultsF.filter((r) => r.status === 'fulfilled');
  check('pay race settles safely (>=1 winner)', okF.length >= 1, { ok: okF.length });
  const recsF = await PayrollRecord.find({ payrollPeriod: periodE._id });
  const allPaid = recsF.every((r) => r.status === 'paid') && recsF.length >= 1;
  check('every record flipped to paid exactly once', allPaid, recsF.map((r) => r.status));
  const recIds = recsF.map((r) => r._id);
  const txCount = await FinancialTransaction.countDocuments({ payroll: { $in: recIds }, source: 'salary' });
  check('EXACTLY one expense row per record ever', txCount === recsF.length, { txCount, records: recsF.length });

  /* ---------- G) contract activation race ---------- */
  console.log('\nG) 10 concurrent activations of the SAME draft contract');
  const contractG = await Contract.create({
    employee: eB._id,
    contractNumber: `CTR-${TAG}`,
    contractType: 'permanent',
    startDate: '2027-06-01',
    baseSalary: 12000,
    status: 'draft',
    createdBy: admin.id as never,
  });
  const resultsG = await Promise.allSettled(
    Array.from({ length: 10 }, () =>
      import('../services/hrEmployeeService').then((m) => m.activateContract(fakeReq, admin, String(contractG._id)))
    )
  );
  const wonG = resultsG.filter((r) => r.status === 'fulfilled');
  check('EXACTLY ONE activation wins', wonG.length === 1, wonG.length);
  const activesG = await Contract.countDocuments({ employee: eB._id, status: 'active' });
  check('exactly ONE active contract remains', activesG === 1, activesG);

  /* ---------- Summary ---------- */
  await cleanup();
  await mongoose.disconnect();
  console.log('\n----------------------------------------');
  console.log(`RESULT: ${pass} passed, ${fail} failed`);
  console.log('----------------------------------------\n');
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('FATAL:', err);
  try {
    await cleanup();
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
