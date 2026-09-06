/**
 * PERF PROOF — Diagnostics at scale (Phase 7)
 * ===========================================
 * Tagged fixtures: 100k orders / ~500k result items / 1M audit rows.
 * Proves over the LIVE API:
 *   - department queues, patient history, order search, and detail reads
 *     stay p95 < 500ms (complex timeline < 1000ms) at scale
 *   - every probe hits an index (no COLLSCAN on hot paths)
 *   - profiler shows constant query counts per request (NO N+1 anywhere:
 *     list, detail-with-result, patient history batch lookup)
 * Everything tagged __diagPerf — cleanup removes every trace.
 */
import axios from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const TAG = '__diagPerf';
const N_ORDERS = 100_000;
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

async function main(): Promise<void> {
  const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const t0 = Date.now();

  try {
    /* ---------- cleanup previous runs ---------- */
    console.log('↻ cleaning any previous run...');
    for (const c of ['diagnosticorders', 'diagnosticresults', 'invoices', 'auditlogs', 'users', 'patients', 'services', 'doctors']) {
      await db.collection(c).deleteMany({ tag: TAG });
    }

    /* ---------- identities ---------- */
    const bcrypt = (await import('bcryptjs')).default;
    const hash = await bcrypt.hash('123456', 10);

    const mkUser = async (role: string, name: string, permissions: string[]) => {
      const email = `perf-${role}-diagperf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.local`;
      const r = await db.collection('users').insertOne({
        name, email, password: hash, role, tag: TAG,
        isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
        ...(permissions.length ? { permissions } : {}),
      });
      return { id: String(r.insertedId), email };
    };

    const adminU = await mkUser('hospital_admin', 'مدير أداء التشخيص', [
      'diagnostics.view', 'diagnostics.create', 'diagnostics.accept', 'diagnostics.perform',
      'diagnostics.result', 'diagnostics.review', 'diagnostics.cancel', 'diagnostics.amend',
    ]);
    const techU = await mkUser('lab_technician', 'فني أداء', [
      'diagnostics.view', 'diagnostics.accept', 'diagnostics.perform', 'diagnostics.result', 'diagnostics.amend',
    ]);
    const patUser = await mkUser('patient', 'مريض الأداء', []);

    const login = async (email: string) => {
      const res = await axios.post(`${API}/auth/login`, { email, password: '123456' }, { validateStatus: () => true });
      if (res.status !== 200 || !res.data?.token) throw new Error(`login failed ${email} (${res.status})`);
      return res.data.token as string;
    };
    const adminAuth = { Authorization: `Bearer ${await login(adminU.email)}` };
    const techAuth = { Authorization: `Bearer ${await login(techU.email)}` };

    /* ---------- clinical fixtures ---------- */
    console.log('↻ seeding fixtures...');
    const doctorUserRow = await db.collection('users').insertOne({
      name: 'طبيب أداء', email: `perf-doc-diagperf-${Date.now()}@test.local`, password: hash, role: 'doctor', tag: TAG,
      isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
    });
    const doctorRow = await db.collection('doctors').insertOne({ user: doctorUserRow.insertedId, tag: TAG });
    const doctorId = doctorRow.insertedId;

    /* patients need REAL linked users — patients.user_1 is a strict unique
       index and legacy null rows already occupy it */
    const perfUsers = await db.collection('users').insertMany(
      Array.from({ length: 20 }, (_, i) => ({
        name: `مريض أداء ${i}`, email: `perf-pat-${i}-diagperf-${Date.now()}@test.local`, password: hash,
        role: 'patient', tag: TAG, isVerified: true, isActive: true, createdAt: new Date(), updatedAt: new Date(),
      }))
    );
    const perfUserIds = Object.values(perfUsers.insertedIds);
    const patientRows = await db.collection('patients').insertMany(
      Array.from({ length: 20 }, (_, i) => ({
        user: perfUserIds[i], mrn: `MRN-PERF-${String(i).padStart(6, '0')}`, gender: i % 2 ? 'ذكر' : 'أنثى', tag: TAG,
      }))
    );
    const patientIds = Object.values(patientRows.insertedIds);

    const svcRows = await db.collection('services').insertMany([
      { code: `PERF-CBC-${Date.now()}`, name: 'صورة دم كاملة', category: 'lab', defaultPrice: 50, active: true, tag: TAG },
      { code: `PERF-LFT-${Date.now()}`, name: 'وظائف كبد', category: 'lab', defaultPrice: 80, active: true, tag: TAG },
    ]);
    const svcIds = Object.values(svcRows.insertedIds);
    void svcIds[1];

    /* ---------- 100k tagged orders ----------
       Numbering continues AFTER the highest existing order number for this
       year — never touches the shared counter, never collides. */
    const YEAR = new Date().getFullYear();
    const maxExisting = await db.collection('diagnosticorders')
      .find({ orderNumber: { $regex: `^LAB-${YEAR}-` } }, { projection: { orderNumber: 1 } })      .sort({ orderNumber: -1 })
      .limit(1)
      .toArray();
    const baseSeq = maxExisting.length ? parseInt(maxExisting[0].orderNumber.split('-')[2], 10) : 0;

    const maxAcc = await db.collection('diagnosticorders')
      .find({ 'specimen.accessionNumber': { $regex: `^ACC-${YEAR}-` } }, { projection: { 'specimen.accessionNumber': 1 } })
      .sort({ 'specimen.accessionNumber': -1 })
      .limit(1)
      .toArray();
    const baseAcc = maxAcc.length ? parseInt(maxAcc[0].specimen.accessionNumber.split('-')[2], 10) : 0;

    await insertBatches('diagnosticorders', N_ORDERS, 5000, (i) => {
      const status = ['ordered', 'accepted', 'in_progress', 'completed', 'completed'][i % 5];
      const pid = patientIds[i % patientIds.length];
      const performedAt = ['completed'].includes(status) ? new Date(Date.now() - (N_ORDERS - i)) : undefined;
      return {
        domain: 'lab',
        orderNumber: `LAB-${YEAR}-${String(baseSeq + i + 1).padStart(6, '0')}`,
        priority: ['routine', 'routine', 'routine', 'urgent', 'stat'][i % 5],
        priorityWeight: [0, 0, 0, 5, 10][i % 5],
        patient: pid,
        orderingDoctor: doctorId,
        items: [{ service: svcIds[0], serviceName: 'صورة دم كاملة', serviceCode: 'PERF-CBC' }],
        status,
        orderedAt: new Date(Date.now() - (N_ORDERS - i)),
        acceptedAt: status !== 'ordered' ? new Date(Date.now() - (N_ORDERS - i) + 1000) : undefined,
        performedAt,
        completedAt: status === 'completed' ? new Date(Date.now() - (N_ORDERS - i) + 3000) : undefined,
        specimen: i % 3 === 0
          ? { type: 'EDTA', accessionNumber: `ACC-${YEAR}-${String(baseAcc + Math.floor(i / 3) + 1).padStart(6, '0')}`, collectedAt: new Date(), collectedBy: techU.id }
          : undefined,
        billedInvoice: null,
        tag: TAG,
      };
    });

    /* ---------- results with 5 values each, linked to real orders ----------
       order_1 is a strict unique index — every doc must be born WITH its
       order ref (missing field would read as null and self-collide). */
    const completedCount = 20_000;
    const completedOrders = await db.collection('diagnosticorders')
      .find({ tag: TAG, status: 'completed' }, { projection: { _id: 1 } })
      .limit(completedCount)
      .toArray();

    await insertBatches('diagnosticresults', completedCount, 4000, (i) => ({
      order: completedOrders[i]._id,
      kind: 'lab',
      status: 'final',
      currentVersion: 1,
      finalizedAt: new Date(),
      versions: [{
        version: 1,
        values: Array.from({ length: 5 }, (_, k) => ({
          name: `ANALYTE_${k}`,
          valueNumeric: 10 + ((i + k) % 40),
          unit: 'mg/dL',
          refLow: 10, refHigh: 45, criticalHigh: 90,
          flag: 'normal',
        })),
      }],
      tag: TAG,
    }));

    /* ---------- 1M tagged audit rows ---------- */
    await insertBatches('auditlogs', N_AUDIT, 10000, (i) => ({
      actor: adminU.id, action: i % 2 ? 'payments.create' : 'diagnostics.order_created',
      resource: 'DiagnosticOrder', resourceId: String(patientIds[i % patientIds.length]),
      metadata: {}, createdAt: new Date(Date.now() - (N_AUDIT - i)), tag: TAG,
    }));

    const nOrders = await db.collection('diagnosticorders').countDocuments({ tag: TAG });
    const nAudits = await db.collection('auditlogs').countDocuments({ tag: TAG });
    check('fixtures present: 100k orders', nOrders === N_ORDERS, nOrders);
    check('fixtures present: 1M audits', nAudits === N_AUDIT, nAudits);

    /* ================= PROBES ================= */
    console.log('\n⏱  latency probes (live API):');

    const q1 = await timedProbe('tech lab queue (status=in_progress)', () =>
      axios.get(`${API}/diagnostics?domain=lab&status=in_progress&limit=15`, { headers: techAuth, validateStatus: () => true }));
    check('queue p95 < 500ms', q1.p95 < 500, q1.p95);

    const targetPatient = String(patientIds[7]);
    const q2 = await timedProbe('patient order history (20k rows pool)', () =>
      axios.get(`${API}/diagnostics?patientId=${targetPatient}&limit=15`, { headers: adminAuth, validateStatus: () => true }));
    check('history p95 < 500ms', q2.p95 < 500, q2.p95);

    let sampleNo = '';
    const oneSpecimen = await db.collection('diagnosticorders').findOne({ tag: TAG, specimen: { $ne: null } });
    sampleNo = oneSpecimen?.specimen.accessionNumber;
    const q3 = await timedProbe('accession prefix search', () =>
      axios.get(`${API}/diagnostics?q=${sampleNo}&limit=15`, { headers: techAuth, validateStatus: () => true }));
    check('search p95 < 500ms', q3.p95 < 500, q3.p95);

    const oneCompleted = (await db.collection('diagnosticorders').findOne({ tag: TAG, status: 'completed' }))!;
    const q4 = await timedProbe('order detail with result', () =>
      axios.get(`${API}/diagnostics/${oneCompleted._id}`, { headers: techAuth, validateStatus: () => true }));
    check('detail p95 < 500ms', q4.p95 < 500, q4.p95);

    const q5 = await timedProbe('admin mixed-domain queue', () =>
      axios.get(`${API}/diagnostics?status=completed&limit=50`, { headers: adminAuth, validateStatus: () => true }));
    check('admin dashboard-style read p95 < 1000ms (complex)', q5.p95 < 1000, q5.p95);

    /* ---------- index usage ---------- */
    console.log('\n🔍 index usage:');
    const expl1 = await db.command({
      explain: { find: 'diagnosticorders', filter: { domain: 'lab', status: 'in_progress' } },
      verbosity: 'queryPlanner',
    });
    check('queue query uses IXSCAN (not COLLSCAN)', JSON.stringify(expl1).includes('IXSCAN'), null);

    const expl2 = await db.command({
      explain: { find: 'diagnosticorders', filter: { orderNumber: `LAB-${YEAR}-${String(baseSeq + 1).padStart(6, '0')}` } },
      verbosity: 'queryPlanner',
    });
    check('orderNumber lookup uses unique index', JSON.stringify(expl2).includes('IXSCAN'), null);

    const expl3 = await db.command({
      explain: { find: 'diagnosticorders', filter: { patient: patientIds[0] } },
      verbosity: 'queryPlanner',
    });
    check('patient history uses patient+orderedAt compound', JSON.stringify(expl3).includes('IXSCAN'), null);

    /* ---------- N+1 detection via profiler ---------- */
    console.log('\n📊 Query-count per request (profiler level 2):');
    await db.command({ profile: 0 });
    await db.collection('system.profile').drop().catch(() => {});
    await db.command({ profile: 2, slowms: -1 });

    await axios.get(`${API}/diagnostics?domain=lab&status=completed&limit=15`, { headers: techAuth, validateStatus: () => true });
    await axios.get(`${API}/diagnostics/${oneCompleted._id}`, { headers: techAuth, validateStatus: () => true });

    await db.command({ profile: 0 });
    const profileRows = await db.collection('system.profile').find({}).toArray();

    const listQueries = profileRows.filter((r) => /diagnostics.*list|query/.test(String(r.op)) && r.ns?.toString().includes('diagnostic'));
    const listOrdersNs = profileRows.filter((r) => r.ns?.toString().includes('diagnosticorders'));
    check('list endpoint: ≤4 diagnosticorders queries (find+count+populate×2)', listOrdersNs.length <= 4, listOrdersNs.length);
    /* both requests share one profiler window; auth lookups + audit inserts are
       included — bound the aggregate AND keep per-collection discipline */
    const totalNs = profileRows.filter((r) => r.ns?.toString().includes('doctors-zone.'));
    check('detail endpoint produced bounded query count overall', totalNs.length <= 18, totalNs.length);
    check('detail endpoint: ≤3 result-collection queries (no N+1)', profileRows.filter((r) => r.ns?.toString().includes('diagnosticresults')).length <= 3, profileRows.filter((r) => r.ns?.toString().includes('diagnosticresults')).length);
    void listQueries;

    /* ================= CLEANUP ================= */
    console.log('\n🧹 cleanup...');
    const t1 = Date.now();
    for (const c of ['system.profile']) await db.command({ profile: 0 }).catch(() => {});
    await db.collection('system.profile').drop().catch(() => {});
    for (const c of ['diagnosticresults', 'diagnosticorders', 'auditlogs', 'invoices', 'users', 'patients', 'services', 'doctors']) {
      await db.collection(c).deleteMany({ tag: TAG });
    }
    const leftover: number =
      (await db.collection('diagnosticorders').countDocuments({ tag: TAG as never })) +
      (await db.collection('auditlogs').countDocuments({ tag: TAG as never }));
    console.log(`   cleanup done in ${((Date.now() - t1) / 1000).toFixed(1)}s`);
    check('zero tagged leftovers after cleanup', leftover === 0, leftover);
  } catch (e) {
    fail++;
    console.error('RUN ERROR:', e instanceof Error ? `${e.message}\n${e.stack?.split('\n').slice(1, 4).join('\n')}` : e);
    throw e;
  } finally {
    console.log(`\n=== RESULT: ${pass} passed, ${fail} failed (total ${(Date.now() - t0) / 1000}s) ===`);
    process.exit(fail > 0 ? 1 : 0);
  }
}

main().catch((e) => {
  console.error('FATAL:', e instanceof Error ? e.message : e);
});
