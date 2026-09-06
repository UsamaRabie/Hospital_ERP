/**
 * BILLING PERFORMANCE PROOF (§24)
 * ===============================
 * Seeds a realistic financial dataset DIRECTLY into Mongo (raw inserts,
 * bypassing app validation for speed):
 *   - 100,000 invoices   (tagged __billingPerf)
 *   - 300,000 collections against them
 *   - 1,000,000 audit rows (mixed actions)
 * Then measures REAL API latencies (p50/p95/max) for the money endpoints
 * and uses the MongoDB profiler to prove the invoice detail endpoint is
 * NOT N+1. Everything tagged — cleanup removes every trace.
 *
 * RUN: npx ts-node --transpile-only src/scripts/billing-perf.ts
 * Needs: server on :5000 (fresh restart to reset rate limiter), local mongo
 */
import axios from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const TAG = '__billingPerf';
const N_INVOICES = 100_000;
const N_PAYMENTS = 300_000;
const N_AUDIT = 1_000_000;

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   ✅ ${name}`);
  } else {
    fail++;
    console.log(`   ❌ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 160)}` : ''}`);
  }
}

async function timedProbe(
  label: string,
  fn: () => Promise<unknown>,
  iterations = 12
): Promise<{ p95: number; max: number }> {
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = Date.now();
    await fn();
    times.push(Date.now() - t0);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.min(times.length - 1, Math.floor(iterations * 0.95))];
  const max = times[times.length - 1];
  console.log(`   ⏱  ${label}: median=${times[Math.floor(iterations / 2)]}ms p95=${p95}ms max=${max}ms`);
  return { p95, max };
}

async function insertBatches(col: string, total: number, batch: number, make: (i: number) => Record<string, unknown>): Promise<void> {
  for (let done = 0; done < total; done += batch) {
    const docs: Record<string, unknown>[] = [];
    for (let i = done; i < Math.min(done + batch, total); i++) docs.push(make(i));
    await mongoose.connection.db!.collection(col).insertMany(docs, { ordered: false });
  }
}

async function countTagged(db: mongoose.mongo.Db, col: string): Promise<number> {
  return db.collection(col).countDocuments({ tag: TAG });
}

async function main(): Promise<void> {
  const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const t0 = Date.now();

  try {
    /* ---------- cleanup previous runs ---------- */
    console.log('↻ cleaning any previous run...');
    for (const c of ['invoices', 'payments', 'financialtransactions', 'auditlogs', 'users', 'patients']) {
      await db.collection(c).deleteMany({ tag: TAG });
    }

    /* ---------- identities ---------- */
    const bcrypt = (await import('bcryptjs')).default;
    const hash = await bcrypt.hash('123456', 10);
    const accEmail = `perf-acc-billingperf-${Date.now()}@test.local`;
    const accUser = await db.collection('users').insertOne({
      name: 'محاسب أداء', email: accEmail, password: hash, role: 'accountant', tag: TAG,
      isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
      permissions: [
        'finance.view', 'finance.manage', 'finance.reports',
        'services.view', 'invoices.view', 'invoices.create', 'invoices.issue', 'invoices.cancel',
        'payments.view', 'payments.record', 'payments.reverse',
        'expenses.view', 'expenses.create', 'expenses.manage', 'expenses.delete', 'salaries.view', 'salaries.pay',
      ],
    });
    const login = await axios.post(`${API}/auth/login`, { email: accEmail, password: '123456' }, { validateStatus: () => true });
    if (login.status !== 200 || !login.data?.token) throw new Error(`login failed (${login.status}): ${JSON.stringify(login.data).slice(0, 150)}`);
    const auth = { Authorization: `Bearer ${login.data.token}` };

    const patUser = await db.collection('users').insertOne({
      name: 'مريض أداء مالي', email: `perf-pat-billingperf-${Date.now()}@test.local`, password: hash, role: 'patient', tag: TAG,
      isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
    });
    const patIns = await db.collection('patients').insertOne({ user: patUser.insertedId, source: 'reception', mrn: `PERF-FIN-${String(1).padStart(7, '0')}`, tag: TAG });
    const patientId = patIns.insertedId;
    const actorId = accUser.insertedId;

    /* ---------- seed invoices ---------- */
    console.log(`▸ seeding ${N_INVOICES.toLocaleString()} invoices...`);
    const now = new Date();
    let invSeq = 0;
    await insertBatches('invoices', N_INVOICES, 5000, (i) => {
      invSeq++;
      return {
        invoiceNumber: `INV-PERF-${String(i + 1).padStart(8, '0')}`,
        patient: patientId,
        items: [{ _id: new mongoose.Types.ObjectId(), serviceCode: 'CONSULTATION', serviceName: 'استشارة أداء', quantity: 1, unitPrice: 100, discount: 0, tax: 0, total: 100 }],
        subtotal: 100, discount: 0, tax: 0, total: 100,
        amountPaid: i % 3 === 0 ? 100 : 0,
        balance: i % 3 === 0 ? 0 : 100,
        status: i % 3 === 0 ? 'paid' : 'issued',
        paymentStatus: i % 3 === 0 ? 'paid' : 'unpaid',
        currency: 'SAR',
        notes: `${TAG}-${i % 50}`, /* searchable slice */
        createdAt: new Date(now.getTime() - i * 1000),
        createdBy: actorId,
        tag: TAG,
      };
    });

    /* ---------- seed collections + ledger ---------- */
    console.log(`▸ seeding ${N_PAYMENTS.toLocaleString()} collections + ledger entries...`);
    let paySeq = 0;
    const invoiceIds: mongoose.Types.ObjectId[] = [];
    /* sample invoice ids spread across the collection for anchored payments */
    const sampleInvoices = await db.collection('invoices')
      .find({ tag: TAG }, { projection: { _id: 1 } })
      .limit(N_PAYMENTS)
      .toArray();
    invoiceIds.push(...sampleInvoices.map((d) => d._id as mongoose.Types.ObjectId));

    await insertBatches('payments', N_PAYMENTS, 5000, () => {
      paySeq++;
      const inv = invoiceIds[paySeq - 1];
      return {
        paymentNumber: `PAY-PERF-${String(paySeq).padStart(8, '0')}`,
        receiptNumber: `RCPT-PERF-${String(paySeq).padStart(8, '0')}`,
        invoice: inv,
        patient: patientId,
        amount: 25,
        method: ['cash', 'card', 'bank_transfer'][paySeq % 3],
        receivedBy: actorId,
        receivedAt: new Date(now.getTime() - paySeq * 500),
        status: 'completed',
        currency: 'SAR',
        tag: TAG,
      };
    });

    await insertBatches('financialtransactions', N_PAYMENTS, 5000, (i) => ({
      type: 'collection',
      source: 'payment',
      amount: 25,
      patient: patientId,
      transactionDate: new Date(now.getTime() - i * 500),
      description: `${TAG}-ledger`,
      createdBy: actorId,
      tag: TAG,
    }));

    /* ---------- seed audit ---------- */
    console.log(`▸ seeding ${N_AUDIT.toLocaleString()} audit rows...`);
    const actions = ['payments.record', 'receipt.viewed', 'auth.login', 'invoices.issue'];
    await insertBatches('auditlogs', N_AUDIT, 10_000, (i) => ({
      user: actorId,
      action: actions[i % actions.length],
      resource: 'Payment',
      resourceId: String(i),
      metadata: { seq: i },
      createdAt: new Date(now.getTime() - i * 100),
      tag: TAG,
    }));

    console.log(`▸ seed complete in ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);

    /* ---------- latency probes (REAL HTTP) ---------- */
    console.log('⏱  Latency budgets (p95):');

    const list1 = await timedProbe('invoice list p1 (q=none)', () =>
      axios.get(`${API}/invoices?page=1&limit=20`, { headers: auth }));
    check('invoice list p1 p95 < 400ms', list1.p95 < 400, list1);

    const listQ = await timedProbe('invoice list search q=tag-slice', () =>
      axios.get(`${API}/invoices?q=${TAG}-7&page=1&limit=20`, { headers: auth }));
    check('invoice search p95 < 600ms', listQ.p95 < 600, listQ);

    const listPaid = await timedProbe('invoice list status=paid deep page', () =>
      axios.get(`${API}/invoices?status=paid&page=40&limit=20`, { headers: auth }));
    check('filtered/deep-page p95 < 800ms', listPaid.p95 < 800, listPaid);

    const payList = await timedProbe('collections list p1', () =>
      axios.get(`${API}/payments?page=1&limit=20`, { headers: auth }));
    check('collections list p95 < 400ms', payList.p95 < 400, payList);

    /* Realistic receipt lookup: a specific RCPT number (≈1 row).
       Prefix probes are covered by the invoice-search case above. */
    const paySearch = await timedProbe('collections search by receipt number', () =>
      axios.get(`${API}/payments?q=RCPT-PERF-00012345&page=1&limit=20`, { headers: auth }));
    check('receipt-number search p95 < 400ms', paySearch.p95 < 400, paySearch);

    const rep = await timedProbe('finance report today', () =>
      axios.get(`${API}/finance/report?period=day`, { headers: auth }), 8);
    check('finance report p95 < 1200ms', rep.p95 < 1200, rep);

    const dash = await timedProbe('dashboard summary (finance block)', () =>
      axios.get(`${API}/dashboard/summary`, { headers: auth }), 8);
    check('dashboard p95 < 1200ms', dash.p95 < 1200, dash);

    /* ---------- write-path sanity at scale ---------- */
    /* JWT permissions derive from ROLE constants only — use an admin for creation */
    const adminEmail = `perf-adm-billingperf-${Date.now()}@test.local`;
    await db.collection('users').insertOne({
      name: 'مدير أداء', email: adminEmail, password: hash, role: 'hospital_admin', tag: TAG,
      isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
    });
    const admLogin = await axios.post(`${API}/auth/login`, { email: adminEmail, password: '123456' }, { validateStatus: () => true });
    if (admLogin.status !== 200 || !admLogin.data?.token) throw new Error(`admin login failed (${admLogin.status})`);
    const tWrite = Date.now();
    const svcId = (await axios.get(`${API}/services?limit=1`, { headers: auth })).data?.services?.[0]?._id;
    const mkInv = await axios.post(`${API}/invoices`,
      { patientId: String(patientId), items: [{ serviceId: svcId, quantity: 1 }] },
      { headers: { Authorization: `Bearer ${admLogin.data.token}` } });
    check('create invoice still < 2s at scale', mkInv.status === 201 && Date.now() - tWrite < 2000, mkInv.status);

    /* ---------- N+1 detection via profiler ---------- */
    console.log('\n⏱  Query-count per request (profiler level 2):');
    await db.command({ profile: 0 });
    await db.collection('system.profile').drop().catch(() => undefined);
    await db.command({ profile: 2 });
    try {
      const target = (await axios.get(`${API}/invoices?page=1&limit=20`, { headers: auth })).data?.invoices?.[0]?._id;
      await axios.get(`${API}/invoices/${target}`, { headers: auth });
      await axios.get(`${API}/payments?page=1&limit=20`, { headers: auth });
    } finally {
      await db.command({ profile: 0 });
    }
    const profileRows = await db.collection('system.profile').find({}).toArray();
    const invoiceQueries = profileRows.filter((r) => r.ns?.toString().startsWith('doctors-zone.invoices'));
    const paymentQueries = profileRows.filter((r) => r.ns?.toString().startsWith('doctors-zone.payments'));
    console.log(`   invoices touched by ${invoiceQueries.length} queries across 3 requests`);
    console.log(`   payments touched by ${paymentQueries.length} queries in list request`);
    check('no N+1 on invoice detail+list (≤6 invoice queries)', invoiceQueries.length <= 6, invoiceQueries.length);
    check('no N+1 on collections list (≤4 payment queries)', paymentQueries.length <= 4, paymentQueries.length);

    /* ---------- volume assertions ---------- */
    const nInv = await countTagged(db, 'invoices');
    const nPay = await countTagged(db, 'payments');
    check(`seeded ≥100k invoices (${nInv})`, nInv >= N_INVOICES);
    check(`seeded ≥300k collections (${nPay})`, nPay >= N_PAYMENTS);  } finally {
    /* ================= CLEANUP ================= */
    console.log('\n🧹 cleaning up tagged fixtures...');
    const t1 = Date.now();
    for (const c of ['auditlogs', 'financialtransactions', 'payments', 'invoices', 'users', 'patients']) {
      const r = await db.collection(c).deleteMany({ tag: TAG });
      if (r.deletedCount) console.log(`   ${c}: −${r.deletedCount}`);
    }
    await db.collection('system.profile').drop().catch(() => undefined);
    await db.command({ profile: 0 }).catch(() => undefined);
    console.log(`   cleanup done in ${((Date.now() - t1) / 1000).toFixed(1)}s`);
    let leftover = 0;
    for (const c of ['invoices', 'payments', 'financialtransactions', 'auditlogs', 'users', 'patients']) {
      leftover += await db.collection(c).countDocuments({ tag: TAG });
    }
    check('zero tagged leftovers after cleanup', leftover === 0, leftover);
  }

  console.log('\n────────────────────────────────────────');
  console.log(`  BILLING PERF RESULT: ${pass} passed, ${fail} failed`);
  console.log('────────────────────────────────────────\n');
  await mongoose.disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error('💥 crashed:', e instanceof Error ? e.message : e);
  try {
    const db = mongoose.connection.db;
    if (db) {
      for (const c of ['auditlogs', 'financialtransactions', 'payments', 'invoices', 'users', 'patients']) {
        await db.collection(c).deleteMany({ tag: TAG }).catch(() => undefined);
      }
    }
    await mongoose.disconnect();
  } catch { /* noop */ }
  process.exit(1);
});
