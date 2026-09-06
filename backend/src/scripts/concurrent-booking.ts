/**
 * CONCURRENT BOOKING TEST (§4)
 * ----------------------------
 * Fires N simultaneous real HTTP booking requests for the SAME
 * doctor + date + startTime and asserts:
 *   - exactly ONE succeeds (201)
 *   - every other request gets a controlled conflict (409)
 *   - MongoDB contains exactly ONE active appointment for that slot
 *
 * RUN: npx ts-node src/scripts/concurrent-booking.ts
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import axios from 'axios';

dotenv.config();

import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import Appointment from '../models/Appointment';
import Branch from '../models/Branch';
import Department from '../models/Department';
import Specialty from '../models/Specialty';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5000';
const N = parseInt(process.env.E2E_CONCURRENCY || '12', 10);
const TAG = Date.now();

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.error(`  ❌ ${name}`, detail !== undefined ? JSON.stringify(detail).slice(0, 250) : '');
  }
}

async function main() {
  const uri = process.env.E2E_MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI required');
  await mongoose.connect(uri);

  const api = axios.create({ baseURL: BASE_URL, validateStatus: () => true });
  const pw = 'ConcPass!12345';

  /* ---------- arrange ---------- */
  let branch = await Branch.findOne({ isActive: true });
  if (!branch) branch = await Branch.create({ name: `فرع ${TAG}`, city: 'القاهرة', isMain: true });
  let department = await Department.findOne({ isActive: true });
  if (!department) department = await Department.create({ name: `قسم ${TAG}`, branch: branch._id });
  let specialty = await Specialty.findOne({ isActive: true });
  if (!specialty) specialty = await Specialty.create({ name: `تخصص ${TAG}`, department: department._id });

  const adminUser = await User.create({
    name: 'Concurrency Admin',
    email: `conc-admin-${TAG}@test.local`,
    password: pw,
    role: 'hospital_admin',
    phone: `011${String(TAG).slice(-8)}`,
    isVerified: true,
    isActive: true,
  });
  const loginRes: any = await api.post('/api/auth/login', { email: adminUser.email, password: pw });
  const adminAuth = { Authorization: `Bearer ${loginRes.data?.token}` };

  const docUser = await User.create({
    name: 'Concurrency Doctor',
    email: `conc-doc-${TAG}@test.local`,
    password: pw,
    role: 'doctor',
    phone: `012${String(TAG).slice(-8)}`,
    isVerified: true,
    isActive: true,
  });
  const doctor = await Doctor.create({
    user: docUser._id,
    specialtyRef: specialty._id,
    department: department._id,
    branch: branch._id,
    consultationFee: 200,
    slotDuration: 30,
    employmentStatus: 'active',
    isApproved: true,
  });

  // Full working week so any near-future date works
  const days = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'].map((day) => ({
    day,
    isWorking: true,
    periods: [{ start: '08:00', end: '20:00' }],
    breaks: [],
  }));
  await api.put(`/api/doctors-admin/${doctor._id}/schedule`, { days, slotDuration: 30 }, { headers: adminAuth });

  // One shared patient receiving N racing bookings
  const patUser = await User.create({
    name: 'Concurrency Patient',
    email: `conc-pat-${TAG}@test.local`,
    password: pw,
    role: 'patient',
    phone: `013${String(TAG).slice(-8)}`,
    isVerified: true,
    isActive: true,
  });
  const patient = await Patient.create({ user: patUser._id, source: 'reception' });

  // Pick a slot at least tomorrow, mid-schedule
  const target = new Date(Date.now() + 2 * 24 * 3600 * 1000);
  const ymd = new Date(target.getTime() - target.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const START = '10:00';

  /* ---------- act: fire N simultaneous REAL HTTP requests ---------- */
  console.log(`\n🚀 Firing ${N} simultaneous booking requests for ${ymd} @ ${START}...\n`);
  const attempts = Array.from({ length: N }, (_, i) =>
    api.post(
      '/api/appointments/reception',
      {
        patientId: String(patient._id),
        doctorId: String(doctor._id),
        date: ymd,
        startTime: START,
        reason: `سباق حجز #${i}`,
        familyMemberName: `متسابق-${i}`,
      },
      { headers: adminAuth }
    )
  );
  const results = await Promise.all(attempts);

  const byStatus = results.reduce((acc: Record<number, number>, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1;
    return acc;
  }, {});
  const successes = results.filter((r) => r.status === 201);
  const conflicts = results.filter((r) => [400, 409].includes(r.status));

  console.log('   status breakdown:', byStatus);

  check(`exactly one booking succeeded (got ${successes.length})`, successes.length === 1);
  check(
    `remaining ${N - successes.length} got controlled conflict responses (got ${conflicts.length})`,
    successes.length + conflicts.length === N,
    byStatus
  );

  /* ---------- assert DB truth (engine stores LOCAL midnight) ---------- */
  const dayStart = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600 * 1000);
  const docs = await Appointment.find({
    doctor: doctor._id,
    date: { $gte: dayStart, $lt: dayEnd },
    startTime: START,
    status: { $nin: ['cancelled', 'rejected', 'rescheduled'] },
  });
  check(`MongoDB holds exactly ONE active appointment for the slot (found ${docs.length})`, docs.length === 1, docs.map((d) => d.status));

  // Cross-check via the availability engine: slot must now be taken
  const avail: any = await api.get(`/api/appointments/range-availability?doctorId=${doctor._id}&from=${ymd}&days=1`);
  const dayRow = (avail.data?.days || []).find((d: any) => String(d.date).slice(0, 10) === ymd);
  const slotRow = (dayRow?.slots || []).find((s: any) => s.startTime === START);
  check('availability engine reports the slot as no longer available', !!slotRow && (slotRow.isAvailable ?? slotRow.available) === false, slotRow);

  console.log('\n══════════════════════════════════');
  console.log(`CONCURRENCY RESULT: ${passed} passed, ${failed} failed`);
  failures.forEach((f) => console.log(`  - ${f}`));

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('💥 crashed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
