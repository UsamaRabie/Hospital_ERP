/**
 * E2E PROOF — Advanced HR: Overtime, Employee Advances, Payroll Settings,
 *             Payroll Adjustments, Contract Amend/Renew, GL Payroll Posting,
 *             HR Analytics, RBAC (Phase 15)
 * ============================================================================
 * Runs against a LIVE server. Proves:
 *   - Overtime: create → approve → confirm (GET status) → reject → cancel
 *               duplicate/invalid-transition rejection (non-2xx)
 *   - Employee Advances: create → approve → confirm → reject
 *   - Payroll settings: GET defaults → PUT update → GET reflects
 *   - Payroll period + adjustment integration (calculate → approve → adjust →
 *     verify adjustmentTotal → revert)
 *   - GL payroll posting: 409 PAYROLL_ACCOUNTS_NOT_CONFIGURED → seed salary
 *     GL accounts → post OK (netTotal>0, journalId) → idempotent re-post
 *   - Contract amend (promotion) + renew (newEndDate) recorded on the contract
 *   - HR Analytics: dashboard / workforce / attendance / payroll
 *   - RBAC: nurse without phase-15 permissions is 403
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 * Run:     $env:E2E_MONGO_URI="mongodb://localhost:27017/doctors-zone"; npx ts-node src/scripts/e2e-hr-payroll.ts
 */
import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const E2E_MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `HRP15-E2E-${Date.now()}`;
const STAMP = Date.now();

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`[  PASS  ] ${name}`);
  } else {
    fail++;
    console.log(`[  FAIL  ] ${name}${detail !== undefined ? `: ${JSON.stringify(detail).slice(0, 220)}` : ''}`);
  }
}

function client(token?: string): AxiosInstance {
  return axios.create({
    baseURL: API,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    validateStatus: () => true,
  });
}

async function loginAs(email: string, password = 'Admin@123456'): Promise<string> {
  const res = await axios.post(`${API}/auth/login`, { email, password });
  if (!res.data?.token) throw new Error(`login failed ${email}: ${JSON.stringify(res.data).slice(0, 120)}`);
  return res.data.token;
}

/* Deterministic far-future payroll window, unique per run. Deliberately offset
   from e2e-hr.ts (which uses 2031..2033) to avoid any window collision. */
function payrollWindow(): { from: string; to: string } {
  const year = 2034 + (STAMP % 2);
  const month = 1 + (Math.floor(STAMP / 1000) % 11); // Jan..Nov
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return {
    from: `${year}-${String(month).padStart(2, '0')}-01`,
    to: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

async function main(): Promise<void> {
  await mongoose.connect(E2E_MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  ADVANCED HR / PAYROLL E2E (Phase 15)');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Employee } = await import('../models/Employee');
  const { default: SalaryConfig } = await import('../models/SalaryConfig');
  const { default: Contract } = await import('../models/Contract');
  const { default: PayrollPeriod } = await import('../models/PayrollPeriod');
  const { default: PayrollRecord } = await import('../models/PayrollRecord');
  const { default: FinancialTransaction } = await import('../models/FinancialTransaction');
  const { default: Account } = await import('../models/Account');
  const { default: JournalEntry } = await import('../models/JournalEntry');

  /* ── 0. fixtures ─────────────────────────────────────────────── */
  console.log('▶ SECTION 0 — fixtures');
  const mkUser = async (role: string, name: string): Promise<{ id: string; email: string }> => {
    const email = `${TAG.toLowerCase()}-${role}-${Math.random().toString(36).slice(2, 7)}@test.local`;
    const u = await User.create({ name, email, password: 'Admin@123456', role, isVerified: true, isActive: true });
    return { id: String(u._id), email };
  };
  const adminU = await mkUser('hospital_admin', 'مدير الموارد البشرية المتقدمة');
  const nurseU = await mkUser('nurse', 'ممرض بدون صلاحيات المرحلة 15');

  const admin = client(await loginAs(adminU.email));
  const nurse = client(await loginAs(nurseU.email));

  /* A base employee for overtime / advance requests (they resolve by id). */
  const baseEmp = await Employee.create({
    name: `موظف أساس ${TAG}`,
    employeeCode: `HRP15-B-${STAMP % 1000000}`,
    employmentStatus: 'active',
    createdBy: adminU.id as never,
  });
  const baseEmpId = String(baseEmp._id);

  /* ── 1. OVERTIME ─────────────────────────────────────────────── */
  console.log('\n▶ SECTION 1 — Overtime');
  let r = await admin.post('/hr/overtime', {
    date: new Date().toISOString().slice(0, 10),
    startTime: '18:00',
    endTime: '20:00',
    reason: 'عمل إضافي للتجربة المرحلة الخامسة عشرة',
    employeeId: baseEmpId,
  });
  const ot1 = r.data?.overtime?._id ?? r.data?.overtime?.id;
  check('OT#1 created as pending', r.status >= 200 && r.status < 300 && r.data?.overtime?.status === 'pending', r.data);
  check('OT#1 requestedMinutes computed (120)', r.data?.overtime?.requestedMinutes === 120, r.data?.overtime?.requestedMinutes);

  r = await admin.patch(`/hr/overtime/${ot1}/approve`);
  check('OT#1 approved', r.status >= 200 && r.status < 300 && r.data?.overtime?.status === 'approved', r.data);

  r = await admin.get('/hr/overtime', { params: { status: 'approved' } });
  const otHit = (r.data?.items ?? []).find((x: { _id?: string }) => String(x._id) === ot1);
  check('GET ?status=approved returns OT#1', r.status === 200 && !!otHit, r.data?.items?.length);

  /* reject a second one */
  r = await admin.post('/hr/overtime', {
    date: new Date().toISOString().slice(0, 10),
    startTime: '09:00',
    endTime: '10:00',
    reason: 'طلب اضافي سيتم رفضه لضغط العمل',
    employeeId: baseEmpId,
  });
  const ot2 = r.data?.overtime?._id ?? r.data?.overtime?.id;
  r = await admin.patch(`/hr/overtime/${ot2}/reject`, { reason: 'ضغط عمل شديد' });
  check('OT#2 rejected', r.status >= 200 && r.status < 300 && r.data?.overtime?.status === 'rejected', r.data);

  /* cancel a third one */
  r = await admin.post('/hr/overtime', {
    date: new Date().toISOString().slice(0, 10),
    startTime: '12:00',
    endTime: '14:00',
    reason: 'طلب اضافي سيتم الغاؤه لتصحيح المواعيد',
    employeeId: baseEmpId,
  });
  const ot3 = r.data?.overtime?._id ?? r.data?.overtime?.id;
  r = await admin.patch(`/hr/overtime/${ot3}/cancel`, { cancellationReason: 'تصحيح المواعيد' });
  check('OT#3 cancelled', r.status >= 200 && r.status < 300 && r.data?.overtime?.status === 'cancelled', r.data);

  /* invalid transition: approving an already-cancelled one → non-2xx */
  r = await admin.patch(`/hr/overtime/${ot3}/approve`);
  check('Approve cancelled OT rejected (non-2xx)', r.status >= 400, { s: r.status, c: r.data?.code });

  /* invalid transition: re-approving an already-approved one → non-2xx */
  r = await admin.patch(`/hr/overtime/${ot1}/approve`);
  check('Re-approve approved OT rejected (non-2xx)', r.status === 409, { s: r.status, c: r.data?.code });

  /* ── 2. ADVANCES ─────────────────────────────────────────────── */
  console.log('\n▶ SECTION 2 — Employee Advances');
  r = await admin.post('/hr/advances', {
    amount: 3000,
    installments: 3,
    reason: 'سلفة تجريبية لتغطية نفقات الطوارئ',
    employeeId: baseEmpId,
  });
  const adv1 = r.data?.advance?._id ?? r.data?.advance?.id;
  check('Advance#1 created as pending', r.status >= 200 && r.status < 300 && r.data?.advance?.status === 'pending', r.data);
  check('Advance#1 installmentAmount computed (1000)', r.data?.advance?.installmentAmount === 1000, r.data?.advance?.installmentAmount);

  r = await admin.patch(`/hr/advances/${adv1}/approve`);
  check('Advance#1 approved', r.status >= 200 && r.status < 300 && r.data?.advance?.status === 'approved', r.data);

  r = await admin.get('/hr/advances', { params: { status: 'approved' } });
  const advHit = (r.data?.items ?? []).find((x: { _id?: string }) => String(x._id) === adv1);
  check('GET ?status=approved returns Advance#1', r.status === 200 && !!advHit, r.data?.items?.length);

  /* create + reject another */
  r = await admin.post('/hr/advances', {
    amount: 500,
    installments: 2,
    reason: 'سلفة سيتم رفضها لعدم استحقاق الموظف',
    employeeId: baseEmpId,
  });
  const adv2 = r.data?.advance?._id ?? r.data?.advance?.id;
  r = await admin.patch(`/hr/advances/${adv2}/reject`, { reason: 'غير مستحق' });
  check('Advance#2 rejected', r.status >= 200 && r.status < 300 && r.data?.advance?.status === 'rejected', r.data);

  /* invalid transition: re-approve an already-approved advance → non-2xx */
  r = await admin.patch(`/hr/advances/${adv1}/approve`);
  check('Re-approve approved advance rejected (non-2xx)', r.status === 409, { s: r.status, c: r.data?.code });

  /* ── 3. PAYROLL SETTINGS ─────────────────────────────────────── */
  console.log('\n▶ SECTION 3 — Payroll Settings');
  r = await admin.get('/hr/payroll-settings');
  const settingsKeys = r.data?.settings ? Object.keys(r.data.settings) : [];
  check('GET settings returns defaults shape (overtimeRate, enabled flags, ...)', r.status === 200 && ['overtimeRate', 'overtimeEnabled', 'advanceRecoveryEnabled', 'expectedWorkingDays'].every((k) => settingsKeys.includes(k)), r.data?.settings);

  r = await admin.put('/hr/payroll-settings', { overtimeRate: 2.75, overtimeEnabled: true, advanceRecoveryEnabled: true, expectedWorkingDays: 26 });
  check('PUT settings updates overtimeRate to 2.75', r.status >= 200 && r.status < 300 && r.data?.settings?.overtimeRate === 2.75, r.data?.settings);

  r = await admin.get('/hr/payroll-settings');
  check('GET settings reflects overtimeRate 2.75 (persisted)', r.status === 200 && r.data?.settings?.overtimeRate === 2.75, r.data?.settings?.overtimeRate);

  /* ── 4. PAYROLL PERIOD + ADJUSTMENT INTEGRATION ──────────────── */
  console.log('\n▶ SECTION 4 — Payroll period + adjustment');
  const win = payrollWindow();
  /* scratch-window cleanup so re-runs never orphan records/txs */
  const stalePeriodIds = (
    await PayrollPeriod.find({ from: { $lte: new Date(win.to) }, to: { $gte: new Date(win.from) } }).select('_id').lean()
  ).map((p) => String(p._id));
  if (stalePeriodIds.length) {
    const staleRecordIds = (await PayrollRecord.find({ payrollPeriod: { $in: stalePeriodIds } }).select('_id').lean()).map((x) => String(x._id));
    await FinancialTransaction.deleteMany({ payroll: { $in: staleRecordIds } });
    await PayrollRecord.deleteMany({ payrollPeriod: { $in: stalePeriodIds } });
    await PayrollPeriod.deleteMany({ _id: { $in: stalePeriodIds } });
  }

  /* seed an employee with a pay basis so calculate materializes a record */
  const payEmp = await Employee.create({
    name: `موظف رواتب ${TAG}`,
    employeeCode: `HRP15-P-${STAMP % 1000000}`,
    employmentStatus: 'active',
    createdBy: adminU.id as never,
  });
  const payEmpId = String(payEmp._id);
  await SalaryConfig.findOneAndUpdate(
    { employee: payEmp._id },
    {
      $set: {
        baseSalary: 8000,
        housingAllowance: 0,
        transportAllowance: 0,
        otherAllowances: [],
        fixedDeductions: [],
        currency: 'SAR',
        effectiveFrom: new Date(0),
        effectiveTo: null,
      },
      $setOnInsert: { createdBy: adminU.id as never },
    },
    { upsert: true }
  );

  r = await admin.post('/hr/payroll/periods', win);
  const periodId = r.data?.period?._id ?? r.data?.period?.id;
  check('Payroll period created', r.status === 201 || r.status === 200, r.data);

  r = await admin.post(`/hr/payroll/periods/${periodId}/calculate`);
  check('Period calculated', r.status === 200, r.data);

  r = await admin.patch(`/hr/payroll/periods/${periodId}/approve`);
  check('Period approved', r.status === 200, r.data);

  const payRecord = await PayrollRecord.findOne({ payrollPeriod: periodId, employee: payEmp._id });
  const payRecordId = payRecord ? String(payRecord._id) : '';
  check('Payroll record exists for seeded employee', !!payRecordId, payRecord);

  const netBefore = payRecord?.netSalary ?? 0;

  /* adjustment on the approved record */
  r = await admin.post('/hr/adjustments', {
    payrollRecord: payRecordId,
    type: 'bonus',
    amount: 100,
    label: 'مكافأة أداء',
    reason: 'مكافأة الأداء المتميز للشهر',
  });
  const adjId = r.data?.adjustment?._id ?? r.data?.adjustment?.id;
  check('Adjustment created as applied', r.status === 201 || r.status === 200 && r.data?.adjustment?.status === 'applied', r.data);
  check('Adjustment amount +100 (bonus)', r.data?.adjustment?.amount === 100, r.data?.adjustment?.amount);

  r = await admin.get(`/hr/payroll/records/${payRecordId}`);
  check('Record shows adjustmentTotal +100', r.data?.record?.adjustmentTotal === 100, r.data?.record?.adjustmentTotal);
  check('Record netSalary increased by 100', r.data?.record?.netSalary === netBefore + 100, { netBefore, netAfter: r.data?.record?.netSalary });

  /* revert it — note: revertAdjustment returns the pre-update in-memory doc
     (status still 'applied'), so verify persisted state instead of the echo */
  r = await admin.patch(`/hr/adjustments/${adjId}/revert`, { reason: 'تصحيح المكافأة' });
  check('Adjustment revert call succeeds (200)', r.status === 200, r.data);

  r = await admin.get('/hr/adjustments', { params: { recordId: payRecordId } });
  const revertedAdj = (r.data?.items ?? []).find((x: { _id?: string }) => String(x._id) === adjId);
  check('Adjustment persisted as reverted', !!revertedAdj && revertedAdj.status === 'reverted', revertedAdj);

  r = await admin.get(`/hr/payroll/records/${payRecordId}`);
  check('Record adjustmentTotal back to 0 after revert', r.data?.record?.adjustmentTotal === 0, r.data?.record?.adjustmentTotal);

  /* ── 5. GL PAYROLL POSTING ───────────────────────────────────── */
  console.log('\n▶ SECTION 5 — GL Payroll Posting');
  /* Remove our own HRP15-tagged salary accounts (if left from a prior run) so
     the PAYROLL_ACCOUNTS_NOT_CONFIGURED gate is exercised deterministically. */
  await Account.deleteMany({ name: { $regex: /HRP15/ } });

  r = await admin.patch(`/hr/payroll/periods/${periodId}/post`);
  if (r.status === 409 && r.data?.code === 'PAYROLL_ACCOUNTS_NOT_CONFIGURED') {
    check('First post returns 409 PAYROLL_ACCOUNTS_NOT_CONFIGURED', true, r.data);
    /* seed salary GL accounts: expense prefix 520, liability prefix 210 */
    const expCode = `520${String(STAMP % 1000).padStart(3, '0')}`;
    const liabCode = `210${String(STAMP % 1000).padStart(3, '0')}`;
    await Account.findOneAndUpdate(
      { code: expCode },
      { $setOnInsert: { name: 'Salaries Expense HRP15', nameAr: 'مصروف رواتب المرحلة 15', type: 'expense', normalBalance: 'debit', isActive: true, level: 0 } },
      { upsert: true }
    );
    await Account.findOneAndUpdate(
      { code: liabCode },
      { $setOnInsert: { name: 'Salaries Payable HRP15', nameAr: 'مستحقات رواتب المرحلة 15', type: 'liability', normalBalance: 'credit', isActive: true, level: 0 } },
      { upsert: true }
    );
    r = await admin.patch(`/hr/payroll/periods/${periodId}/post`);
  } else {
    check('GL accounts already configured (skip 409 path on re-run)', r.status === 200, r.data);
  }

  const posting = r.data?.posting;
  check('GL post succeeds (200)', r.status === 200, r.data);
  check('posting.netTotal > 0', typeof posting?.netTotal === 'number' && posting.netTotal > 0, posting);
  check('posting.journalId present', !!posting?.journalId, posting);
  check('posting.records >= 1', (posting?.records ?? 0) >= 1, posting);

  const journalCount = await JournalEntry.countDocuments({ sourceType: 'payroll', sourceId: periodId });
  check('Exactly ONE payroll journal persisted', journalCount === 1, journalCount);

  /* idempotent re-post — no duplicate, same magnitude */
  const firstNet = posting?.netTotal;
  r = await admin.patch(`/hr/payroll/periods/${periodId}/post`);
  const repost = r.data?.posting;
  check('Re-post is idempotent (alreadyPosted or same netTotal)', r.status === 200 && ((repost?.alreadyPosted === true) || repost?.journalId || repost?.netTotal === firstNet), repost);
  const journalCount2 = await JournalEntry.countDocuments({ sourceType: 'payroll', sourceId: periodId });
  check('No duplicate journal on re-post', journalCount2 === 1, journalCount2);

  /* ── 6. CONTRACT AMEND + RENEW ───────────────────────────────── */
  console.log('\n▶ SECTION 6 — Contract amend + renew');
  const cEmp = await Employee.create({
    name: `موظف عقود ${TAG}`,
    employeeCode: `HRP15-C-${STAMP % 1000000}`,
    employmentStatus: 'active',
    createdBy: adminU.id as never,
  });
  const contract = await Contract.create({
    employee: cEmp._id,
    contractNumber: `HRP15-CTR-${STAMP % 1000000}`,
    contractType: 'permanent',
    employmentType: 'full_time',
    startDate: new Date('2025-01-01'),
    endDate: new Date('2030-12-31'),
    status: 'active',
    baseSalary: 10000,
    workingHoursPerWeek: 40,
    workingDaysPerWeek: 5,
    noticePeriodDays: 0,
    currency: 'SAR',
    createdBy: adminU.id as never,
    amendments: [],
  });
  const contractId = String(contract._id);

  r = await admin.patch(`/hr/contracts/${contractId}/amend`, { type: 'promotion', newBaseSalary: 12000, reason: 'ترقية وظيفية' });
  check('Contract amended (promotion) -> baseSalary 12000', r.status === 200 && r.data?.contract?.baseSalary === 12000, r.data?.contract);
  check('Amendment recorded (>=1)', Array.isArray(r.data?.contract?.amendments) && r.data.contract.amendments.length >= 1, r.data?.contract?.amendments?.length);
  check('Amendment has type promotion', (r.data?.contract?.amendments ?? []).some((a: { type?: string }) => a.type === 'promotion'), r.data?.contract?.amendments);

  r = await admin.post(`/hr/contracts/${contractId}/renew`, { newEndDate: '2035-12-31', newBaseSalary: 13000, reason: 'تمديد العقد' });
  const newEndIso = r.data?.contract?.endDate ? new Date(r.data.contract.endDate).toISOString().slice(0, 10) : '';
  check('Contract renewed -> endDate 2035-12-31', r.status === 200 && newEndIso === '2035-12-31', { s: r.status, endDate: r.data?.contract?.endDate, newEndIso });
  check('Renewal recorded as amendment type renewal', (r.data?.contract?.amendments ?? []).some((a: { type?: string }) => a.type === 'renewal'), r.data?.contract?.amendments?.length);

  /* ── 7. HR ANALYTICS ─────────────────────────────────────────── */
  console.log('\n▶ SECTION 7 — HR Analytics');
  r = await admin.get('/hr/analytics/dashboard');
  const dash = r.data?.dashboard;
  check('Dashboard returns 200 + top-level keys', r.status === 200 && !!dash && ['workforce', 'attendance', 'leave', 'payroll', 'overtime', 'advances'].every((k) => k in dash), dash && Object.keys(dash));

  r = await admin.get('/hr/analytics/workforce');
  const wf = r.data?.analytics;
  check('Workforce returns 200 + total/active', r.status === 200 && wf && typeof wf.total === 'number' && typeof wf.active === 'number', wf);

  r = await admin.get('/hr/analytics/attendance');
  const att = r.data?.analytics;
  check('Attendance returns 200 + total/present', r.status === 200 && att && typeof att.total === 'number' && typeof att.present === 'number', att);

  r = await admin.get('/hr/analytics/payroll');
  const pr = r.data?.analytics;
  check('Payroll returns 200 + periods/netTotal', r.status === 200 && pr && typeof pr.periods === 'number' && typeof pr.netTotal === 'number', pr);

  /* ── 8. RBAC ─────────────────────────────────────────────────── */
  console.log('\n▶ SECTION 8 — RBAC');
  r = await nurse.get('/hr/analytics/dashboard');
  check('Nurse denied HR analytics (403)', r.status === 403, r.data);

  r = await nurse.post('/hr/adjustments', { payrollRecord: payRecordId, type: 'bonus', amount: 10, label: 'محاولة', reason: 'محاولة غير مصرحة' });
  check('Nurse denied payroll adjustment create (403)', r.status === 403, r.data);

  r = await nurse.put('/hr/payroll-settings', { overtimeRate: 3 });
  check('Nurse denied payroll settings update (403)', r.status === 403, r.data);

  r = await nurse.patch(`/hr/payroll/periods/${periodId}/post`);
  check('Nurse denied payroll GL post (403)', r.status === 403, r.data);

  await mongoose.disconnect();
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULT: ${pass} passed, ${fail} failed`);
  console.log('════════════════════════════════════════\n');
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('E2E ERROR:', err?.message || err);
  process.exit(1);
});
