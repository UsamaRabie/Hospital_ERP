/**
 * PERFORMANCE SMOKE — Clinical visit workflow (Phase 5 §34)
 * =========================================================
 * Simulates a busy clinic day: N encounters each with performed
 * services, documentation, completion and invoice generation.
 * Reports averages/p95 per operation against explicit budgets.
 *
 * Prereqs: server on :5000, local DB migrated+seeded.
 */
import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const ENCOUNTERS = Number(process.env.PERF_N || 60);

interface Stats { n: number; total: number; max: number; samples: number[] }
function stats(): Stats {
  return { n: 0, total: 0, max: 0, samples: [] };
}
function record(s: Stats, ms: number): void {
  s.n++;
  s.total += ms;
  s.max = Math.max(s.max, ms);
  s.samples.push(ms);
}
function p95(s: Stats): number {
  if (!s.samples.length) return 0;
  const sorted = [...s.samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
}
function report(label: string, s: Stats, budgetMs: number): boolean {
  const avg = s.total / Math.max(s.n, 1);
  const ok = p95(s) <= budgetMs;
  console.log(
    `   ${ok ? '✅' : '❌'} ${label}: n=${s.n} avg=${avg.toFixed(1)}ms max=${s.max.toFixed(0)}ms p95=${p95(s).toFixed(1)}ms (budget p95 ≤ ${budgetMs}ms)`
  );
  return ok;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n══════════════════════════════════');
  console.log(`  CLINICAL PERF SMOKE — ${ENCOUNTERS} encounters`);
  console.log('══════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Doctor } = await import('../models/Doctor');
  const { default: Patient } = await import('../models/Patient');
  const { default: Appointment } = await import('../models/Appointment');
  const { default: Service } = await import('../models/Service');

  /* identities */
  const stamp = Date.now();
  const dEmail = `perf-doctor-${stamp}@test.local`;
  const rEmail = `perf-reception-${stamp}@test.local`;
  const dUser = await User.create({ name: 'د. أداء', email: dEmail, password: '123456', role: 'doctor' });
  const dDoc = await Doctor.create({ user: dUser._id, specialty: 'طبيب عام', gender: 'male', employmentStatus: 'active', isApproved: true });
  const rUser = await User.create({ name: 'استقبال أداء', email: rEmail, password: '123456', role: 'receptionist' });
  const patientUser = await User.create({
    name: 'مريض أداء',
    email: `perf-pat-${stamp}@test.local`,
    password: '123456',
    role: 'patient',
  });
  const patient = await Patient.create({ user: patientUser._id, gender: 'ذكر' });

  const login = async (email: string): Promise<string> => {
    const res = await axios.post(`${API}/auth/login`, { email, password: '123456' });
    if (!res.data?.token) throw new Error(`login failed ${email}`);
    return res.data.token as string;
  };
  const doctorToken = await login(dEmail);
  const receptionToken = await login(rEmail);

  const client = (token: string): AxiosInstance =>
    axios.create({ baseURL: API, headers: { Authorization: `Bearer ${token}` }, validateStatus: () => true });

  const dApi = client(doctorToken);
  const rApi = client(receptionToken);

  const svcA = await Service.findOneAndUpdate(
    { code: 'CONSULTATION' },
    { $setOnInsert: { code: 'CONSULTATION', name: 'استشارة', category: 'consultation', defaultPrice: 350, active: true } },
    { upsert: true, new: true }
  );
  const svcB = await Service.create({
    code: `PERF_LAB_${stamp}`,
    name: 'تحليل أداء',
    category: 'lab',
    defaultPrice: 120,
    active: true,
  });

  /* fixtures */
  const apptIds: string[] = [];
  for (let i = 0; i < ENCOUNTERS; i++) {
    const a = await Appointment.create({
      patient: patient._id,
      doctor: dDoc._id,
      date: new Date(),
      startTime: `${String(6 + (i % 12)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
      endTime: `${String(6 + (i % 12)).padStart(2, '0')}:${i % 2 ? '50' : '20'}`,
      status: 'checked_in',
      amount: 350,
    });
    apptIds.push(String(a._id));
  }

  /* measured operations */
  const tCatalog = stats();
  const tStart = stats();
  const tAdd = stats();
  const tDocument = stats();
  const tComplete = stats();
  const tInvoice = stats();
  const failures: string[] = [];

  for (let i = 0; i < ENCOUNTERS; i++) {
    let t0 = performance.now();
    const cat = await dApi.get('/services/catalog');
    record(tCatalog, performance.now() - t0);
    if (cat.status !== 200) failures.push(`catalog#${i}:${cat.status}`);

    t0 = performance.now();
    const v = await dApi.post('/visits', { appointmentId: apptIds[i], chiefComplaint: 'أداء' });
    record(tStart, performance.now() - t0);
    if (![200, 201].includes(v.status)) {
      failures.push(`start#${i}:${v.status}`);
      continue;
    }
    const vid = v.data?.visit?._id;

    t0 = performance.now();
    const a1 = await dApi.post(`/visits/${vid}/services`, { serviceId: String(svcA._id), quantity: 1 });
    record(tAdd, performance.now() - t0);
    if (a1.status !== 201) failures.push(`add#${i}:${a1.status}`);

    t0 = performance.now();
    const a2 = await dApi.post(`/visits/${vid}/services`, { serviceId: String(svcB._id), quantity: 1 });
    record(tAdd, performance.now() - t0);
    if (a2.status !== 201) failures.push(`add2#${i}:${a2.status}`);

    t0 = performance.now();
    const doc = await dApi.put(`/visits/${vid}`, {
      diagnosis: 'تشخيص أداء',
      clinicalNotes: 'ملاحظات أداء',
    });
    record(tDocument, performance.now() - t0);
    if (doc.status !== 200) failures.push(`doc#${i}:${doc.status}`);

    t0 = performance.now();
    const done = await dApi.post(`/visits/${vid}/complete`);
    record(tComplete, performance.now() - t0);
    if (done.status !== 200) failures.push(`complete#${i}:${done.status}`);

    t0 = performance.now();
    const inv = await rApi.post(`/visits/${vid}/invoice`);
    record(tInvoice, performance.now() - t0);
    if (![200, 201].includes(inv.status)) failures.push(`invoice#${i}:${inv.status}`);
  }

  console.log('— Results —');
  let allOk = true;
  allOk = report('GET  /services/catalog        ', tCatalog, 300) && allOk;
  allOk = report('POST /visits (start encounter) ', tStart, 250) && allOk;
  allOk = report('POST /visits/:id/services      ', tAdd, 150) && allOk;
  allOk = report('PUT  /visits/:id (document)    ', tDocument, 200) && allOk;
  allOk = report('POST /visits/:id/complete      ', tComplete, 300) && allOk;
  allOk = report('POST /visits/:id/invoice       ', tInvoice, 500) && allOk;

  if (failures.length) {
    console.log(`\n   ⚠️ HTTP failures (${failures.length}): ${failures.slice(0, 8).join(', ')}`);
    allOk = false;
  } else {
    console.log('\n   ✅ zero HTTP failures across the run');
  }

  console.log(`\n════════ RESULT: ${allOk ? 'PASS' : 'FAIL'} ════════`);

  /* Cleanup — perf fixtures share one day/doctor and would trip the
     db-integrity anti-double-booking audit on later runs */
  try {
    const { default: Visit } = await import('../models/Visit');
    const { default: Invoice } = await import('../models/Invoice');
    const { default: FinancialTransaction } = await import('../models/FinancialTransaction');
    const apptFilter = { _id: { $in: apptIds.map((id) => new mongoose.Types.ObjectId(id)) } };
    const visits = await Visit.find({ appointment: { $in: apptIds } }).select('_id').lean<{ _id: mongoose.Types.ObjectId }[]>();
    const visitIds = visits.map((v) => v._id);
    if (visitIds.length) {
      await Invoice.deleteMany({ visit: { $in: visitIds } });
      await Visit.deleteMany({ _id: { $in: visitIds } });
    }
    await FinancialTransaction.deleteMany({ appointment: { $in: apptIds } });
    await Appointment.deleteMany(apptFilter);
    await User.deleteMany({ email: { $in: [dEmail, rEmail, patientUser.email] } });
    await Patient.deleteOne({ user: patientUser._id });
    await Doctor.deleteOne({ user: dUser._id });
    await Service.deleteOne({ code: svcB.code });
    console.log('   🧹 perf fixtures cleaned up');
  } catch (e) {
    console.log(`   ⚠️ cleanup partial: ${e instanceof Error ? e.message : e}`);
  }

  await mongoose.disconnect();
  if (!allOk) process.exitCode = 1;
}

main().catch((e) => {
  console.error('FATAL:', e instanceof Error ? e.message : e);
  process.exit(1);
});
