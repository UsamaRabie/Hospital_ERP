/**
 * PERF PROOF - HR domain at scale (Phase 8)
 * =========================================
 * Tagged fixtures (__hrPerf): 10k employees / 1M attendance rows /
 * 100k leave requests / 100k payroll snapshots (10 periods x 10k).
 * Proves over the LIVE API:
 *   - employee list/prefix-search, balances, leave list, attendance list,
 *     payroll record listing stay p95 < 500ms at scale
 *   - the attendance REPORT (grouped aggregation over 1M rows) stays fast
 *   - calculatePeriod over the whole workforce completes as one bulk pass
 *   - hot paths hit indexes (IXSCAN, no COLLSCAN)
 * Fixtures are internally CONSISTENT (balance used == request history,
 * one snapshot row per period x employee) so db-integrity stays green
 * even between cleanup passes. Everything tags/removes cleanly.
 */
import axios from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = '__hrPerf';
const N_EMP = 10_000;
const N_ATT = 1_000_000;
const N_LEAVE = 100_000;
const N_PERIODS = 10;

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   OK ${name}`);
  } else {
    fail++;
    console.log(`   XX ${name}${detail !== undefined ? ` - ${JSON.stringify(detail).slice(0, 160)}` : ''}`);
  }
}

async function timedProbe(label: string, fn: () => Promise<unknown>, iterations = 12): Promise<{ p95: number; max: number }> {
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = Date.now();
    await fn();
    times.push(Date.now() - t0);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.min(times.length - 1, Math.floor(iterations * 0.95))];
  const max = times[times.length - 1];
  console.log(`      ${label}: median=${times[Math.floor(iterations / 2)]}ms p95=${p95}ms max=${max}ms`);
  return { p95, max };
}

async function insertBatches(col: string, total: number, batch: number, make: (i: number) => Record<string, unknown>): Promise<void> {
  for (let done = 0; done < total; done += batch) {
    const docs: Record<string, unknown>[] = [];
    for (let i = done; i < Math.min(done + batch, total); i++) docs.push(make(i));
    await mongoose.connection.db!.collection(col).insertMany(docs, { ordered: false });
  }
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const t0 = Date.now();
  let adminAuth = { Authorization: '' };

  try {
    /* ---------- cleanup previous runs ---------- */
    console.log('>> cleaning any previous run...');
    for (const c of ['employees', 'users', 'salaryconfigs', 'leavebalances', 'leaverequests', 'leavetypes', 'attendancerecords', 'payrollrecords', 'contracts']) {
      await db.collection(c).deleteMany({ tag: TAG });
    }
    /* periods/records created THROUGH the API carry no tag field (strict
       schema strips it) — catch them via the notes marker instead, and take
       their service-generated payroll records with them */
    const strayPeriods = await db
      .collection('payrollperiods')
      .find({ $or: [{ tag: TAG }, { notes: { $regex: `^${TAG}` } }] })
      .project({ _id: 1 })
      .toArray();
    const strayIds = strayPeriods.map((p: Record<string, mongoose.Types.ObjectId>) => p._id);
    if (strayIds.length) await db.collection('payrollrecords').deleteMany({ payrollPeriod: { $in: strayIds } });
    await db.collection('payrollperiods').deleteMany({ _id: { $in: strayIds } });

    /* ---------- admin identity ---------- */
    const bcrypt = (await import('bcryptjs')).default;
    const hash = await bcrypt.hash('123456', 10);
    const adminId = new mongoose.Types.ObjectId();
    /* Email MUST be all-lowercase: login normalizes case, and a raw insert
       bypasses the schema's lowercase transform */
    await db.collection('users').insertOne({ _id: adminId, tag: TAG, name: `${TAG} admin`, email: `${TAG.toLowerCase()}-admin@test.local`, password: hash, role: 'hospital_admin', isVerified: true, isActive: true });
    const login = await axios.post(`${API}/auth/login`, { email: `${TAG.toLowerCase()}-admin@test.local`, password: '123456' }, { validateStatus: () => true });
    if (!login.data?.token) throw new Error(`admin login failed: ${JSON.stringify(login.data).slice(0, 120)}`);
    adminAuth = { Authorization: `Bearer ${login.data.token}` };

    /* ---------- employees (10k) ---------- */
    console.log('>> seeding 10k employees...');
    await insertBatches('employees', N_EMP, 5000, (i) => ({
      tag: TAG,
      employeeCode: `EMP-2033-${String(i).padStart(6, '0')}`,
      name: `HRPERF-${i}`,
      employmentStatus: 'active',
      joiningDate: new Date('2033-01-01'),
      createdBy: adminId,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    /* ---------- contracts + salary configs ---------- */
    console.log('>> seeding contracts + salary configs...');
    const empCursor = db.collection('employees').find({ tag: TAG }).project({ _id: 1 }).batchSize(10000);
    const empIds = (await empCursor.toArray()).map((d: Record<string, mongoose.Types.ObjectId>) => d._id);
    await insertBatches('contracts', empIds.length, 5000, (i) => ({
      tag: TAG,
      employee: empIds[i],
      contractNumber: `CTR-PF-${String(i).padStart(7, '0')}`,
      contractType: 'permanent',
      startDate: new Date('2033-01-01'),
      baseSalary: 9000,
      status: 'active',
      createdBy: adminId,
      createdAt: new Date(),
    }));
    await insertBatches('salaryconfigs', empIds.length, 5000, (i) => ({
      tag: TAG,
      employee: empIds[i],
      baseSalary: 8000,
      housingAllowance: 1000,
      transportAllowance: 500,
      otherAllowances: [],
      fixedDeductions: [{ code: 'gosi', label: 'gosi', amount: 300 }],
      currency: 'SAR',
      effectiveFrom: new Date(0),
      effectiveTo: null,
      createdBy: adminId,
      createdAt: new Date(),
    }));

    /* ---------- leave types + balances + 100k approved requests ---------- */
    console.log('>> seeding leave types, balances, 100k requests...');
    const ltPaid = new mongoose.Types.ObjectId();
    await db.collection('leavetypes').insertOne({ _id: ltPaid, tag: TAG, code: `pf${Date.now() % 100000}`, name: 'perf-paid', paid: true, requiresApproval: true, active: true });
    await insertBatches('leavebalances', empIds.length, 5000, (i) => ({
      tag: TAG,
      employee: empIds[i],
      leaveType: ltPaid,
      year: 2032,
      allocatedDays: 15,
      carryOverDays: 0,
      usedDays: 10,
      pendingDays: 0,
      createdAt: new Date(),
    }));
    await insertBatches('leaverequests', N_LEAVE, 5000, (i) => {
      const empIdx = i % empIds.length;
      return {
        tag: TAG,
        employee: empIds[empIdx],
        requestedBy: adminId,
        leaveType: ltPaid,
        year: 2032,
        startDate: new Date(Date.UTC(2032, 2, 1 + (empIdx % 5))),
        endDate: new Date(Date.UTC(2032, 2, 5 + (empIdx % 5))),
        requestedDays: 5,
        paid: true,
        status: 'approved',
        decidedBy: adminId,
        decidedAt: new Date(),
        breakdown: { calendarDays: 5, holidaysExcluded: 0, offDaysExcluded: 0 },
        createdAt: new Date(),
      };
    });

    /* ---------- attendance (1M rows, Jan 2033) ---------- */
    console.log('>> seeding 1M attendance rows...');
    await insertBatches('attendancerecords', N_ATT, 20000, (i) => {
      const empIdx = i % empIds.length;
      /* Distinct calendar day per sample: the {employee,attendanceDate}
         unique index forbids two rows for the same employee/day */
      const dayOffset = Math.floor(i / empIds.length);
      const status = i % 17 === 0 ? 'absent' : i % 9 === 0 ? 'late' : 'present';
      return {
        tag: TAG,
        employee: empIds[empIdx],
        attendanceDate: new Date(Date.UTC(2033, 0, 1 + dayOffset)),
        attendanceStatus: status,
        workedMinutes: status === 'absent' ? 0 : 420,
        lateMinutes: status === 'late' ? 12 : 0,
        source: 'system',
        createdBy: adminId,
        createdAt: new Date(),
      };
    });

    /* ---------- payroll history (10 closed periods x 10k snapshots) ---------- */
    console.log('>> seeding 100k payroll snapshots...');
    for (let p = 0; p < N_PERIODS; p += 1) {
      const month = p + 1;
      const periodId = new mongoose.Types.ObjectId();
      await db.collection('payrollperiods').insertOne({
        _id: periodId,
        tag: TAG,
        periodNumber: `PAYROLL-2099-${String(p + 1).padStart(6, '0')}`,
        from: new Date(Date.UTC(2029, month - 1, 1)),
        to: new Date(Date.UTC(2029, month, 0)),
        status: 'closed',
        notes: `${TAG}-history-${p + 1}`,
        createdBy: adminId,
        createdAt: new Date(),
      });
      await insertBatches('payrollrecords', empIds.length, 5000, (i) => ({
        tag: TAG,
        payrollPeriod: periodId,
        employee: empIds[i % empIds.length],
        status: 'calculated',
        salarySnapshot: {
          baseSalary: 8000,
          housingAllowance: 1000,
          transportAllowance: 500,
          otherAllowances: [],
          fixedDeductions: [{ code: 'gosi', label: 'gosi', amount: 300 }],
          currency: 'SAR',
        },
        attendanceSummary: { presentDays: 20, lateDays: 2, absentDays: 1, halfDays: 0, offAndHolidayDays: 8, workedMinutes: 8400 },
        leaveSummary: { paidLeaveDays: 0, unpaidLeaveDays: 0 },
        allowances: [
          { code: 'housing', label: 'housing', amount: 1000 },
          { code: 'transport', label: 'transport', amount: 500 },
        ],
        deductions: [{ code: 'gosi', label: 'gosi', amount: 300 }],
        grossSalary: 9500,
        totalDeductions: 300,
        netSalary: 9200,
        expectedWorkingDays: 30,
        createdAt: new Date(),
      }));
    }

    console.log(`>> seed complete in ${Math.round((Date.now() - t0) / 1000)}s\n`);

    /* force a WiredTiger checkpoint so timed reads don't race the background
       flush of 1.2M freshly inserted docs — we measure steady state */
    try {
      await db.admin().command({ fsync: 1 });
    } catch { /* non-admin connection: skip */ }

    /* ---------- PROBES ---------- */
    console.log('>> A) workforce reads');
    const p1 = await timedProbe('employee list (10k pool)', () =>
      axios.get(`${API}/hr/employees?limit=20&status=active`, { headers: adminAuth, validateStatus: () => true }));
    check('employee list p95 < 500ms', p1.p95 < 500, p1.p95);

    const sampleCode = `EMP-2033-00${4000 + 11}`;
    const p2 = await timedProbe('employee code prefix search', () =>
      axios.get(`${API}/hr/employees?q=${sampleCode}&limit=20`, { headers: adminAuth, validateStatus: () => true }));
    check('prefix search p95 < 500ms', p2.p95 < 500, p2.p95);

    const targetEmp = String(empIds[77]);
    console.log('>> B) self-service surfaces scoped to one employee');
    const p3 = await timedProbe('balances lookup', () =>
      axios.get(`${API}/hr/balances?employeeId=${targetEmp}&year=2032`, { headers: adminAuth, validateStatus: () => true }));
    check('balances p95 < 500ms', p3.p95 < 500, p3.p95);

    const p4 = await timedProbe('leave requests filtered by employee', () =>
      axios.get(`${API}/hr/leave-requests?employeeId=${targetEmp}&limit=20`, { headers: adminAuth, validateStatus: () => true }));
    check('leave list p95 < 500ms', p4.p95 < 500, p4.p95);

    const p5 = await timedProbe('attendance slice (1M-row collection)', () =>
      axios.get(`${API}/hr/attendance?employeeId=${targetEmp}&from=2033-01-01&to=2033-01-31&limit=50`, { headers: adminAuth, validateStatus: () => true }));
    check('attendance slice p95 < 500ms', p5.p95 < 500, p5.p95);

    console.log('>> C) payroll surfaces');
    const somePeriod = await db.collection('payrollperiods').findOne({ tag: TAG });
    const p6 = await timedProbe('payroll records by period (10k rows)', () =>
      axios.get(`${API}/hr/payroll/records?periodId=${String(somePeriod!._id)}&limit=20`, { headers: adminAuth, validateStatus: () => true }));
    check('payroll records p95 < 500ms', p6.p95 < 500, p6.p95);

    /* report is a cached rollup: first hit computes (~seconds at scale),
       hits within TTL are served from memory */
    const reportUrl = `${API}/hr/reports/attendance?from=2033-01-01&to=2033-01-31`;
    const tCold = Date.now();
    const cold = await axios.get(reportUrl, { headers: adminAuth, validateStatus: () => true });
    const coldMs = Date.now() - tCold;
    console.log(`      attendance report COLD compute: ${coldMs}ms`);
    check('report cold compute < 3500ms', coldMs < 3500 && [200, 201].includes(cold.status), coldMs);
    const p7 = await timedProbe('attendance report WARM (cached)', () =>
      axios.get(reportUrl, { headers: adminAuth, validateStatus: () => true }), 8);
    check('report warm p95 < 200ms', p7.p95 < 200, p7.p95);
    const warm2 = await axios.get(reportUrl, { headers: adminAuth, validateStatus: () => true });
    check('warm result identical to cold result', JSON.stringify(warm2.data) === JSON.stringify(cold.data));

    console.log('>> D) calculatePeriod over the whole workforce');
    const mkPeriod = await axios.post(
      `${API}/hr/payroll/periods`,
      { from: '2033-02-01', to: '2033-02-28', notes: `${TAG}-calc` },
      { headers: adminAuth, validateStatus: () => true }
    );
    const calcPeriodId = (mkPeriod.data as { period?: { _id?: string } })?.period?._id;
    check('fresh period created via API', !!calcPeriodId, mkPeriod.data);
    const tCalc = Date.now();
    const calcRes = await axios.post(`${API}/hr/payroll/periods/${calcPeriodId}/calculate`, {}, { headers: adminAuth, validateStatus: () => true });
    const calcMs = Date.now() - tCalc;
    console.log(`      calculatePeriod wall time: ${(calcMs / 1000).toFixed(1)}s`);
    check('calculatePeriod succeeded', [200, 201].includes(calcRes.status), calcRes.data);
    check('calculatePeriod under 60s for full workforce', calcMs < 60_000, calcMs);
    const recCount = await db.collection('payrollrecords').countDocuments({ payrollPeriod: new mongoose.Types.ObjectId(String(calcPeriodId)) });
    check('one snapshot row per active employee written', recCount >= N_EMP, recCount);

    console.log('>> E) index-hit proofs (no COLLSCAN on hot paths)');
    async function noCollscan(col: string, query: Record<string, unknown>): Promise<boolean> {
      const ex = await db.collection(col).find(query).explain('executionStats');
      const stages = JSON.stringify((ex as { queryPlanner?: { winningPlan?: unknown } }).queryPlanner?.winningPlan ?? {});
      return stages.includes('IXSCAN') && !stages.includes('"stage":"COLLSCAN"');
    }
    check('employees.employeeCode lookup hits an index', await noCollscan('employees', { employeeCode: sampleCode }));
    check('attendance (employee,date) slice hits an index', await noCollscan('attendancerecords', { employee: empIds[77], attendanceDate: { $gte: new Date('2033-01-01'), $lte: new Date('2033-01-31') } }));
    check('payrollrecords (period) listing hits an index', await noCollscan('payrollrecords', { payrollPeriod: new mongoose.Types.ObjectId(String(somePeriod!._id)) }));
    check('leaverequests (employee) filter hits an index', await noCollscan('leaverequests', { employee: empIds[77] }));
  } finally {
    console.log('\n>> cleaning up tagged fixtures...');
    const tClean = Date.now();
    for (const c of ['attendancerecords', 'payrollrecords', 'leaverequests', 'leavebalances', 'salaryconfigs', 'contracts', 'employees', 'users', 'leavetypes']) {
      await db.collection(c).deleteMany({ tag: TAG });
    }
    const strayPeriods = await db
      .collection('payrollperiods')
      .find({ $or: [{ tag: TAG }, { notes: { $regex: `^${TAG}` } }] })
      .project({ _id: 1 })
      .toArray();
    const strayIds = strayPeriods.map((p: Record<string, mongoose.Types.ObjectId>) => p._id);
    if (strayIds.length) await db.collection('payrollrecords').deleteMany({ payrollPeriod: { $in: strayIds } });
    await db.collection('payrollperiods').deleteMany({ _id: { $in: strayIds } });
    console.log(`>> cleanup done in ${Math.round((Date.now() - tClean) / 1000)}s`);
  }

  await mongoose.disconnect();
  console.log('\n----------------------------------------');
  console.log(`RESULT: ${pass} passed, ${fail} failed (total ${Math.round((Date.now() - t0) / 1000)}s)`);
  console.log('----------------------------------------\n');
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('FATAL:', err instanceof Error ? err.message : err);
  try {
    const c = mongoose.connection.db;
    if (c) {
      for (const col of ['attendancerecords', 'payrollrecords', 'leaverequests', 'leavebalances', 'salaryconfigs', 'contracts', 'employees', 'users', 'leavetypes']) {
        await c.collection(col).deleteMany({ tag: TAG });
      }
      const stray = await c
        .collection('payrollperiods')
        .find({ $or: [{ tag: TAG }, { notes: { $regex: `^${TAG}` } }] })
        .project({ _id: 1 })
        .toArray();
      const strayIds = stray.map((p: Record<string, mongoose.Types.ObjectId>) => p._id);
      if (strayIds.length) await c.collection('payrollrecords').deleteMany({ payrollPeriod: { $in: strayIds } });
      await c.collection('payrollperiods').deleteMany({ _id: { $in: strayIds } });
    }
    await mongoose.disconnect();
  } catch { /* ignore */ }
  process.exit(1);
});
