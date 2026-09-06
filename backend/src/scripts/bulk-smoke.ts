/**
 * LARGE DATASET SMOKE TEST + N+1 VERIFICATION + PERF BASELINE (§6, §7, §11)
 * -------------------------------------------------------------------------
 * Generates a TEMPORARY local dataset via RAW bulk inserts (no API calls):
 *    10,000 patients (+10k users)
 *    50,000 appointments
 *    100,000 audit records
 * All documents are tagged { __bulk: true } and DELETED at the end.
 *
 * Then measures real API latencies and uses the MongoDB profiler to count
 * queries per request (N+1 detection).
 *
 * RUN: npx ts-node src/scripts/bulk-smoke.ts
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import axios from 'axios';

dotenv.config();

import User from '../models/User';
import Doctor from '../models/Doctor';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5000';
const TAG = Date.now();
const N_PATIENTS = 10_000;
const N_APPTS = 50_000;
const N_AUDIT = 100_000;

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.error(`  ❌ ${name}`, detail !== undefined ? JSON.stringify(detail).slice(0, 250) : '');
  }
}

const timings: Array<{ name: string; ms: number[] }> = [];

async function main() {
  const uri = process.env.E2E_MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI required');
  const conn = await mongoose.connect(uri);
  const db = conn.connection.db!;
  const api = axios.create({ baseURL: BASE_URL, validateStatus: () => true, timeout: 60_000 });
  const pw = 'BulkPass!12345';

  /* ---------- accounts for measurement ---------- */
  let branch = await db.collection('branches').findOne({ isActive: true });
  if (!branch) {
    const r = await db.collection('branches').insertOne({ name: `فرع ${TAG}`, city: 'القاهرة', isMain: true, isActive: true });
    branch = await db.collection('branches').findOne({ _id: r.insertedId });
  }
  let department = await db.collection('departments').findOne({ isActive: true });
  if (!department) {
    const r = await db.collection('departments').insertOne({ name: `قسم ${TAG}`, branch: branch!._id, isActive: true });
    department = await db.collection('departments').findOne({ _id: r.insertedId });
  }
  const specialty = await db.collection('specialties').findOne({});

  const adminUser = await User.create({ name: 'Bulk Admin', email: `bulk-admin-${TAG}@test.local`, password: pw, role: 'hospital_admin', phone: `017${String(TAG).slice(-8)}`, isVerified: true, isActive: true });
  const accUser = await User.create({ name: 'Bulk Acc', email: `bulk-acc-${TAG}@test.local`, password: pw, role: 'accountant', phone: `018${String(TAG).slice(-8)}`, isVerified: true, isActive: true });
  const docUser = await User.create({ name: 'Bulk Doctor', email: `bulk-doc-${TAG}@test.local`, password: pw, role: 'doctor', phone: `019${String(TAG).slice(-8)}`, isVerified: true, isActive: true });
  const measureDoctor = await Doctor.create({
    user: docUser._id,
    specialtyRef: specialty?._id,
    department: department!._id,
    branch: branch!._id,
    consultationFee: 200,
    slotDuration: 30,
    employmentStatus: 'active',
    isApproved: true,
  });

  const login = async (u: any) => {
    const r: any = await api.post('/api/auth/login', { email: u.email, password: pw });
    return { Authorization: `Bearer ${r.data.token}` };
  };
  const adminAuth = await login(adminUser);
  const accAuth = await login(accUser);

  /* ================= BULK GENERATION ================= */
  console.log(`\n⏳ Generating dataset: ${N_PATIENTS} patients, ${N_APPTS} appointments, ${N_AUDIT} audit rows...`);
  let t0 = Date.now();

  // --- users + patients ---
  const BATCH = 2000;
  const patientIds: any[] = [];
  for (let i = 0; i < N_PATIENTS; i += BATCH) {
    const n = Math.min(BATCH, N_PATIENTS - i);
    const userDocs = Array.from({ length: n }, (_, j) => ({
      name: `مريض فحص ${i + j}`,
      email: `bulk-p${i + j}-${TAG}@load.local`,
      role: 'patient',
      phone: `0100${String(i + j).padStart(7, '0')}`,
      isVerified: false,
      isActive: true,
      __bulk: TAG,
    }));
    const insUsers = await db.collection('users').insertMany(userDocs);
    const patDocs = Object.values(insUsers.insertedIds).map((uid, j) => ({
      user: uid,
      mrn: `MRN-B${TAG}-${String(i + j).padStart(6, '0')}`,
      source: 'reception',
      __bulk: TAG,
    }));
    const insPats = await db.collection('patients').insertMany(patDocs);
    patientIds.push(...Object.values(insPats.insertedIds));
  }
  console.log(`   patients done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // --- 20 bulk doctors ---
  const docUsers = Array.from({ length: 20 }, (_, j) => ({
    name: `طبيب حمل ${j}`,
    email: `bulk-d${j}-${TAG}@load.local`,
    role: 'doctor',
    phone: `0122${String(j).padStart(7, '0')}`,
    isVerified: true,
    isActive: true,
    __bulk: TAG,
  }));
  const insDocUsers = await db.collection('users').insertMany(docUsers);
  const bulkDoctorIds = Object.values(insDocUsers.insertedIds).map((uid) => uid);
  await db.collection('doctors').insertMany(
    bulkDoctorIds.map((uid) => ({
      user: uid,
      specialtyRef: specialty?._id,
      department: department!._id,
      branch: branch!._id,
      consultationFee: 250,
      slotDuration: 30,
      employmentStatus: 'active',
      isApproved: true,
      __bulk: TAG,
    }))
  );
  const allDoctorIds = [...bulkDoctorIds, measureDoctor._id];

  // --- appointments: spread across ±180 days ---
  /* Slot layout must respect the DB-level unique index
     (doctor + date + startTime). Cycle slot-first so identical
     (doctor, day, slot) triples never repeat within N. */
  t0 = Date.now();
  const nowLocal = new Date();
  const SLOTS_PER_DAY = 20; // 08:00 → 17:30, 30-min steps
  const DOCTOR_CYCLE = 21; // 20 bulk doctors + measured one
  const apptBatches: any[] = [];
  const mkStart = (slot: number) => {
    const minutes = 480 + slot * 30;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${minutes % 60 ? '30' : '00'}`;
  };
  const mkEnd = (slot: number) => {
    const minutes = 480 + slot * 30 + 29;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  };
  for (let i = 0; i < N_APPTS; i += BATCH) {
    const n = Math.min(BATCH, N_APPTS - i);
    apptBatches.push(
      Array.from({ length: n }, (_, j) => {
        const idx = i + j;
        const slot = idx % SLOTS_PER_DAY;
        const dayOffset = (Math.floor(idx / (SLOTS_PER_DAY * DOCTOR_CYCLE)) % 360) - 180;
        const base = new Date(nowLocal.getFullYear(), nowLocal.getMonth(), nowLocal.getDate() + dayOffset);
        return {
          doctor: allDoctorIds[idx % allDoctorIds.length],
          patient: patientIds[idx % patientIds.length],
          date: base,
          startTime: mkStart(slot),
          endTime: mkEnd(slot),
          status: idx % 3 === 0 ? 'completed' : idx % 3 === 1 ? 'confirmed' : 'pending',
          source: idx % 2 ? 'online' : 'reception',
          amount: 250,
          isPaid: idx % 4 === 0,
          __bulk: TAG,
        };
      })
    );
  }
  for (const b of apptBatches) await db.collection('appointments').insertMany(b);
  console.log(`   appointments done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // --- audit records (raw) ---
  t0 = Date.now();
  const actions = ['auth.login', 'patients.create', 'appointments.reschedule', 'finance.report_access', 'prescriptions.create'];
  for (let i = 0; i < N_AUDIT; i += BATCH) {
    const n = Math.min(BATCH, N_AUDIT - i);
    await db.collection('auditlogs').insertMany(
      Array.from({ length: n }, (_, j) => ({
        actor: adminUser._id,
        actorRole: 'hospital_admin',
        action: actions[(i + j) % actions.length],
        resource: 'LoadTest',
        createdAt: new Date(Date.now() - ((i + j) % 7200) * 1000),
        __bulk: TAG,
      }))
    );
  }
  console.log(`   audit records done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  /* ================= PERFORMANCE BASELINE ================= */
  console.log('\n⏱️  API latency under load (median of 5):');
  const timeReq = async (name: string, run: () => any) => {
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const s = Date.now();
      const r = await run();
      if (r.status !== 200) {
        console.log(`   ⚠️ ${name}: HTTP ${r.status}`);
        break;
      }
      times.push(Date.now() - s);
    }
    if (times.length) {
      times.sort((a, b) => a - b);
      const med = times[Math.floor(times.length / 2)];
      timings.push({ name, ms: times });
      console.log(`   ${med > 1500 ? '🐌' : med > 400 ? '🐢' : '⚡'} ${name}: median ${med}ms  [min ${times[0]} / max ${times[times.length - 1]}]`);
    }
  };

  await timeReq('patient search (regex, Arabic term)', () => api.get('/api/staff-patients?q=' + encodeURIComponent('مريض فحص'), { headers: adminAuth }));
  await timeReq('patient search (exact MRN fast path)', () => api.get('/api/staff-patients?q=MRN-B' + TAG + '-004999', { headers: adminAuth }));
  await timeReq('appointment list p1 (populate-heavy)', () => api.get('/api/appointments/all?page=1&limit=20', { headers: adminAuth }));
  await timeReq('appointment list p25 (deep page)', () => api.get('/api/appointments/all?page=25&limit=20', { headers: adminAuth }));
  await timeReq('audit log p1', () => api.get('/api/audit-logs?page=1&limit=20', { headers: adminAuth }));
  await timeReq('audit log p100 (deep)', () => api.get('/api/audit-logs?page=100&limit=20', { headers: adminAuth }));
  await timeReq('dashboard summary (admin)', () => api.get('/api/dashboard/summary', { headers: adminAuth }));
  await timeReq('finance report (month)', () => api.get('/api/finance/report?period=month', { headers: accAuth }));
  await timeReq('doctor availability (range 14d)', () =>
    api.get(`/api/appointments/range-availability?doctorId=${measureDoctor._id}&from=${new Date().toISOString().slice(0, 10)}&days=14`, { headers: adminAuth })
  );

  /* ================= N+1 DETECTION VIA PROFILER ================= */
  console.log('\n🔬 Query-count per request (profiler, level 2):');
  await db.command({ profile: 0 }).catch(() => {});
  await db.collection('system.profile').drop().catch(() => {});
  await db.command({ profile: 2, slowms: -1 });

  const probe = async (label: string, run: () => any) => {
    await sleep(150);
    const r = await run();
    await sleep(400);
    const queries = await db
      .collection('system.profile')
      .aggregate([
        { $match: { op: { $in: ['query', 'getMore'] }, ns: { $not: /^admin\.|system\.profile/ } } },
        { $group: { _id: '$ns', n: { $sum: 1 } } },
        { $sort: { n: -1 } },
      ])
      .toArray();
    const total = queries.reduce((s, q) => s + q.n, 0);
    console.log(`   ${label}: HTTP ${r.status}, ${total} DB queries across ${queries.length} collections`);
    queries.slice(0, 4).forEach((q) => console.log(`      · ${q._id}: ${q.n}`));
    return total;
  };

  const qAppointments = await probe('GET /appointments/all (20 rows)', () => api.get('/api/appointments/all?page=1&limit=20', { headers: adminAuth }));
  // 20 populated rows × 2 pops would be ≥40 queries if N+1; batched $in design keeps it flat
  check('appointments list is NOT N+1 (queries ≤ 15 for 20 rows)', qAppointments <= 15, qAppointments);

  const qDashboard = await probe('GET /dashboard/summary', () => api.get('/api/dashboard/summary', { headers: adminAuth }));
  check('dashboard summary issues bounded queries (≤ 40)', qDashboard <= 40, qDashboard);

  const qSearch = await probe('GET /staff-patients search', () => api.get('/api/staff-patients?q=' + encodeURIComponent('فحص') + '&page=1&limit=20', { headers: adminAuth }));
  check('patient search is NOT N+1 (queries ≤ 15 for 20 rows)', qSearch <= 15, qSearch);

  await db.command({ profile: 0 });

  /* ================= PAYLOAD BOUNDS ================= */
  const bigList: any = await api.get('/api/staff-patients?page=1&limit=100', { headers: adminAuth });
  const bytes = JSON.stringify(bigList.data).length;
  check(`patient list payload stays lean (${(bytes / 1024).toFixed(0)} KB for 100 rows < 3 MB)`, bytes < 3_000_000);
  check('list payload does not embed medicalHistory arrays', !JSON.stringify(bigList.data?.patients || []).includes('"medicalHistory"'));

  /* ================= CLEANUP ================= */
  console.log('\n🧹 Cleaning up bulk dataset...');
  t0 = Date.now();
  await Promise.all([
    db.collection('appointments').deleteMany({ __bulk: TAG }),
    db.collection('patients').deleteMany({ __bulk: TAG }),
    db.collection('auditlogs').deleteMany({ __bulk: TAG }),
  ]);
  await db.collection('users').deleteMany({ __bulk: TAG });
  await db.collection('doctors').deleteMany({ __bulk: TAG });
  await User.deleteMany({ email: new RegExp(`-${TAG}@test.local$`) });
  await Doctor.deleteOne({ _id: measureDoctor._id });
  console.log(`   cleanup done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  console.log('\n══════════════════════════════════');
  console.log(`BULK SMOKE COMPLETE: ${passed} checks passed, ${failed} failed`);
  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

main().catch(async (err) => {
  console.error('💥 crashed:', err instanceof Error ? err.message : err);
  try {
    const db = mongoose.connection.db;
    if (db && TAG) {
      console.log('🧹 emergency cleanup...');
      await Promise.all([
        db.collection('appointments').deleteMany({ __bulk: TAG }),
        db.collection('patients').deleteMany({ __bulk: TAG }),
        db.collection('auditlogs').deleteMany({ __bulk: TAG }),
        db.collection('users').deleteMany({ __bulk: TAG }),
        db.collection('doctors').deleteMany({ __bulk: TAG }),
      ]);
    }
  } catch {}
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
