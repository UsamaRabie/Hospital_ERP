/**
 * PHARMACY PERFORMANCE + N+1 VERIFICATION (Phase 6 gate ⑦)
 * ---------------------------------------------------------
 * Raw-inserts a tagged dataset into the MAIN local db:
 *    20,000 perf patients · 100,000 prescriptions (~180k items)
 *    100,000 dispensing records
 * Then measures REAL API latencies (p50/p95/max) for pharmacy endpoints,
 * uses the MongoDB profiler to prove the pharmacy queue is NOT N+1
 * (batched aggregate totals), and DELETES everything it created.
 *
 * RUN: server must be running.  npx ts-node --transpile-only src/scripts/pharmacy-perf.ts
 */
import axios from 'axios';
import mongoose from 'mongoose';

const TAG = '__pharmacyPerf';
const URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const API = 'http://localhost:5000/api';
const N_PATIENTS = 20000;
const N_RX = 100000;
const N_DISP = 100000;

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) {
    pass += 1;
    console.log(`   ✅ ${name}`);
  } else {
    fail += 1;
    console.log(`   ❌ ${name}`, JSON.stringify(detail));
  }
}

async function timedProbe(
  label: string,
  fn: () => Promise<unknown>,
  iterations = 25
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

async function insertBatches(col: string, total: number, batch: number, make: (i: number) => Record<string, unknown>): Promise<number> {
  let made = 0;
  while (made < total) {
    const n = Math.min(batch, total - made);
    const docs: Record<string, unknown>[] = [];
    for (let i = 0; i < n; i++) docs.push(make(made + i));
    await mongoose.connection.db!.collection(col).insertMany(docs, { ordered: false });
    made += n;
  }
  return made;
}

async function main(): Promise<void> {
  await mongoose.connect(URI);
  const db = mongoose.connection.db!;

  /* ---------- cleanup any previous run first ---------- */
  await db.command({ profile: 0 }).catch(() => {});
  for (const c of ['users', 'patients', 'prescriptions', 'dispensings']) {
    await db.collection(c).deleteMany({ [TAG]: true });
  }

  /* ---------- identities ---------- */
  const bcrypt = (await import('bcryptjs')).default;
  const pwHash = await bcrypt.hash('Perf@123456', 10);
  const adminUser = (
    await db.collection('users').insertOne({
      name: 'Perf Admin', email: 'perf-admin@dz-perf.local', password: pwHash,
      role: 'hospital_admin', phone: '010000000001', isVerified: true, isActive: true, [TAG]: true,
      createdAt: new Date(), updatedAt: new Date(),
    })
  ).insertedId;
  const phUser = (
    await db.collection('users').insertOne({
      name: 'Perf Pharmacist', email: 'perf-pharm@dz-perf.local', password: pwHash,
      role: 'pharmacist', phone: '010000000002', isVerified: true, isActive: true, [TAG]: true,
      createdAt: new Date(), updatedAt: new Date(),
    })
  ).insertedId;

  const login = async (email: string) => {
    const r = await axios.post(`${API}/auth/login`, { email, password: 'Perf@123456' }, { validateStatus: () => true });
    if (r.status !== 200 || !r.data?.token) throw new Error(`login failed (${r.status})`);
    return { Authorization: `Bearer ${r.data.token}` } as Record<string, string>;
  };
  const phAuth = await login('perf-pharm@dz-perf.local');

  /* reuse an existing active doctor for realistic population */
  const doctor = await db.collection('doctors').findOne({ employmentStatus: 'active' });
  if (!doctor) throw new Error('no doctor found');

  console.log(`\n⏳ Generating fixtures: ${N_PATIENTS} patients, ${N_RX} rx, ${N_DISP} dispensings...`);
  const t0 = Date.now();

  const patientIds: mongoose.Types.ObjectId[] = [];
  {
    let made = 0;
    while (made < N_PATIENTS) {
      const batch: Record<string, unknown>[] = [];
      for (let i = 0; i < 5000 && made < N_PATIENTS; i++, made++) {
        const _id = new mongoose.Types.ObjectId();
        patientIds.push(_id);
        batch.push({
          _id, user: new mongoose.Types.ObjectId(), name: `مريض أداء ${made}`, source: 'reception', mrn: `PERF-${String(made).padStart(7, '0')}`,
          [TAG]: true, createdAt: new Date(), updatedAt: new Date(),
        });
      }
      await db.collection('patients').insertMany(batch, { ordered: false });
    }
  }

  const statuses = ['issued', 'issued', 'issued', 'partially_dispensed', 'dispensed'];
  const rxIds: mongoose.Types.ObjectId[] = [];
  {
    let made = 0;
    while (made < N_RX) {
      const batch: Record<string, unknown>[] = [];
      for (let i = 0; i < 5000 && made < N_RX; i++, made++) {
        const _id = new mongoose.Types.ObjectId();
        if (made % 2 === 0) rxIds.push(_id);
        const status = statuses[made % statuses.length];
        const quantity = 1 + (made % 10);
        const remaining = status === 'dispensed' ? 0 : status === 'partially_dispensed' ? Math.max(1, quantity - 2) : quantity;
        batch.push({
          _id, patient: patientIds[made % N_PATIENTS], doctor: doctor._id,
          prescriptionNumber: `RX-2099-${String(9000000 + made).slice(-7)}`,
          items: [{ _id: new mongoose.Types.ObjectId(), medication: `دواء أداء ${made % 500}`, dosage: 'قرص', frequency: 'مرتين', quantity, remainingQuantity: remaining }],
          status, isCancelled: false, notifiedVia: [], createdBy: adminUser,
          [TAG]: true, createdAt: new Date(Date.now() - made * 1000), updatedAt: new Date(),
        });
      }
      await db.collection('prescriptions').insertMany(batch, { ordered: false });
    }
  }

  {
    let made = 0;
    while (made < N_DISP) {
      const batch: Record<string, unknown>[] = [];
      for (let i = 0; i < 5000 && made < N_DISP; i++, made++) {
        batch.push({
          prescriptionId: rxIds[made % rxIds.length], patientId: patientIds[made % N_PATIENTS],
          status: made % 10 === 0 ? 'cancelled' : 'completed',
          items: [{ prescriptionItemId: new mongoose.Types.ObjectId(), medicationName: 'دواء أداء', prescribedQuantity: 5, dispensedQuantity: 5, remainingAfter: 0 }],
          dispensedBy: phUser, completedAt: new Date(Date.now() - made * 1000),
          [TAG]: true, createdAt: new Date(),
        });
      }
      await db.collection('dispensings').insertMany(batch, { ordered: false });
    }
  }
  console.log(`   fixtures ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  try {
    /* ================= LATENCY PROBES ================= */
    console.log('\n⏱  LATENCY (indexed reads over 100k rx / 100k dispensings)');
    const sampleRxId = rxIds[0];
    const q1 = await timedProbe('GET /pharmacy/queue p1 (20 rows)', () =>
      axios.get(`${API}/pharmacy/queue?page=1&limit=20`, { headers: phAuth, validateStatus: () => true })
    );
    check('queue page 1 p95 < 500ms', q1.p95 < 500, q1);
    const q2 = await timedProbe('GET /pharmacy/queue status filter deep', () =>
      axios.get(`${API}/pharmacy/queue?status=partially_dispensed&page=3&limit=20`, { headers: phAuth, validateStatus: () => true })
    );
    check('queue filtered/deep-page p95 < 500ms', q2.p95 < 500, q2);
    const d1 = await timedProbe('GET /pharmacy/dispensing by patient', () =>
      axios.get(`${API}/pharmacy/dispensing?patientId=${patientIds[0]}&page=1&limit=20`, { headers: phAuth, validateStatus: () => true })
    );
    check('dispensing history p95 < 500ms', d1.p95 < 500, d1);
    const g1 = await timedProbe('GET /prescriptions/:id detail', () =>
      axios.get(`${API}/prescriptions/${sampleRxId}`, { headers: phAuth, validateStatus: () => true })
    );
    check('rx detail p95 < 500ms', g1.p95 < 500, g1);

    /* ================= N+1 DETECTION VIA PROFILER ================= */
    console.log('\n🔍 Query-count per request (profiler level 2):');
    await db.collection('system.profile').drop().catch(() => {});
    await db.command({ profile: 1, slowms: -1 });

    await axios.get(`${API}/pharmacy/queue?page=1&limit=20`, { headers: phAuth, validateStatus: () => true });
    let queueQueries = await db.collection('system.profile').countDocuments({ op: { $in: ['query', 'getmore', 'command'] }, ns: { $not: /system\.profile/ } });
    await db.collection('system.profile').drop().catch(() => {});
    await db.command({ profile: 1, slowms: -1 });

    await axios.get(`${API}/pharmacy/dispensing?patientId=${patientIds[1]}&page=1&limit=20`, { headers: phAuth, validateStatus: () => true });
    const dispQueries = await db.collection('system.profile').countDocuments({ op: { $in: ['query', 'getmore', 'command'] }, ns: { $not: /system\.profile/ } });

    await db.command({ profile: 0 });
    console.log(`   queue=${queueQueries} queries · dispensing list=${dispQueries} queries`);
    // 20 populated rows would be 40+ queries if N+1; batched totals keep it flat
    check('pharmacy queue is NOT N+1 (≤ 12 queries for 20 rows)', queueQueries <= 12, queueQueries);
    check('dispensing list is NOT N+1 (≤ 12 queries)', dispQueries <= 12, dispQueries);
  } finally {
    /* ================= CLEANUP ================= */
    await db.command({ profile: 0 }).catch(() => {});
    await db.collection('system.profile').drop().catch(() => {});
    const t1 = Date.now();
    for (const c of ['users', 'patients', 'prescriptions', 'dispensings']) {
      const r = await db.collection(c).deleteMany({ [TAG]: true });
      console.log(`   cleaned ${c}: ${r.deletedCount}`);
    }
    console.log(`   cleanup done in ${((Date.now() - t1) / 1000).toFixed(1)}s`);
  }

  console.log('\n══════════════════════════════════');
  console.log(`PHARMACY PERF RESULT: ${pass} passed, ${fail} failed`);
  console.log('══════════════════════════════════\n');
  await mongoose.disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('💥 crashed:', err instanceof Error ? err.message : err);
  /* best-effort cleanup even on crash */
  try {
    const db = mongoose.connection.db;
    if (db) {
      await db.command({ profile: 0 }).catch(() => {});
      for (const c of ['users', 'patients', 'prescriptions', 'dispensings']) {
        await db.collection(c).deleteMany({ [TAG]: true });
      }
    }
  } catch {}
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
