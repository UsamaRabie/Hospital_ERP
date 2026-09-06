/**
 * PAGINATION VERIFICATION (§5)
 * ----------------------------
 * Requests absurd limits (limit=999999) against every potentially-large
 * endpoint through the REAL API and asserts results stay bounded by
 * MAX_LIMIT (100). Master-data endpoints (departments/specialties/branches)
 * are intentionally skipped — they are small bounded collections.
 *
 * RUN: npx ts-node src/scripts/pagination-check.ts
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
const TAG = Date.now();
const MAX_LIMIT = 100;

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
  const pw = 'PagePass!12345';

  const mk = async (key: string, role: string) =>
    User.create({
      name: key,
      email: `${key}-${TAG}@test.local`,
      password: pw,
      role,
      phone: `016${String(TAG).slice(-8)}`,
      isVerified: true,
      isActive: true,
    });

  const adminU = await mk('page-admin', 'hospital_admin');
  const accU = await mk('page-acc', 'accountant');
  const docUser = await mk('page-doc', 'doctor');
  const patUser = await mk('page-pat', 'patient');

  /* Real Doctor + Patient profiles so doctor/patient-scoped endpoints resolve */
  let branch = await Branch.findOne({ isActive: true });
  if (!branch) branch = await Branch.create({ name: `فرع ${TAG}`, city: 'القاهرة', isMain: true });
  let department = await Department.findOne({ isActive: true });
  if (!department) department = await Department.create({ name: `قسم ${TAG}`, branch: branch._id });
  const specialty = await Specialty.findOne({ isActive: true });
  const pageDoctor = await Doctor.create({
    user: docUser._id,
    specialtyRef: specialty?._id,
    department: department._id,
    branch: branch._id,
    consultationFee: 100,
    slotDuration: 30,
    employmentStatus: 'active',
    isApproved: true,
  });
  const pagePatient = await Patient.create({ user: patUser._id, source: 'reception' });

  const doctorRow = pageDoctor;
  const patientRow = pagePatient;

  const login = async (u: any) => {
    const r: any = await api.post('/api/auth/login', { email: u.email, password: pw });
    return { Authorization: `Bearer ${r.data.token}` };
  };
  const adminAuth = await login(adminU);
  const accAuth = await login(accU);
  const docAuth = await login(docUser);
  const patAuth = await login(patUser);

  /* [name, path, headers, arrayPath] */
  const cases: Array<[string, string, any, string[]]> = [
    ['patients directory', '/api/staff-patients?limit=999999&page=1', adminAuth, ['patients']],
    ['appointments (all)', '/api/appointments/all?limit=999999&page=1', adminAuth, ['appointments']],
    ['employees', '/api/employees?limit=999999', adminAuth, ['employees']],
    ['audit logs', '/api/audit-logs?limit=999999&page=1', adminAuth, ['logs', 'data']],
    ['expenses', '/api/finance/expenses?limit=999999', accAuth, ['expenses']],
    ['salaries', '/api/employees/salaries?limit=999999', accAuth, ['salaries']],
    ['prescriptions (doctor scope)', '/api/prescriptions/doctor', docAuth, ['prescriptions']],
    ['my appointments (patient)', '/api/appointments/my-appointments?limit=999999', patAuth, ['appointments']],
    ['notifications', '/api/notifications?limit=999999', patAuth, ['notifications']],
    ['users manage', '/api/admin/users?limit=999999&page=1', adminAuth, ['users', 'data']],
  ];
  if (patientRow) {
    /* Care relationship is required for doctor→patient history access */
    await Appointment.create({
      doctor: pageDoctor._id,
      patient: pagePatient._id,
      date: new Date(),
      startTime: '09:00',
      endTime: '09:30',
      status: 'completed',
      source: 'reception',
      amount: 100,
    });
    cases.push(['visits for patient', `/api/visits/patient/${patientRow._id}`, docAuth, ['visits']]);
  }
  {
    cases.push(['conversation messages', `/api/messages/${docUser._id}`, patAuth, ['messages']]);
  }

  console.log('\n═══ CLAMP VERIFICATION (requested limit=999999) ═══');
  for (const [name, url, headers, keys] of cases) {
    const r: any = await api.get(url, { headers });
    if (r.status !== 200) {
      check(`${name}: endpoint responds 200`, false, r.status);
      continue;
    }
    let arr: any[] | undefined;
    for (const k of keys) {
      if (Array.isArray(r.data?.[k])) {
        arr = r.data[k];
        break;
      }
    }
    if (!Array.isArray(arr)) {
      check(`${name}: returns an array payload`, false, Object.keys(r.data || {}));
      continue;
    }
    const reportedLimit = r.data?.pagination?.limit ?? r.data?.meta?.limit;
    const bounded = arr.length <= MAX_LIMIT && (reportedLimit === undefined || reportedLimit <= MAX_LIMIT);
    check(
      `${name}: ${arr.length} rows${reportedLimit !== undefined ? `, reported limit=${reportedLimit}` : ''} ≤ ${MAX_LIMIT}`,
      bounded,
      { count: arr.length, reportedLimit }
    );
  }

  /* Sanity: normal small requests still behave */
  const small: any = await api.get('/api/staff-patients?limit=3&page=1', { headers: adminAuth });
  check('explicit small limit honored (limit=3)', Array.isArray(small.data?.patients) && small.data.patients.length <= 3 && small.data.pagination?.limit === 3, {
    n: small.data?.patients?.length,
    lim: small.data?.pagination?.limit,
  });

  console.log('\n══════════════════════════════════');
  console.log(`PAGINATION RESULT: ${passed} passed, ${failed} failed`);
  failures.forEach((f) => console.log(`  - ${f}`));

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('💥 crashed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
