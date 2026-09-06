/**
 * NEGATIVE CASES + RBAC REGRESSION + ERROR HANDLING (§2, §8, §9)
 * --------------------------------------------------------------
 * Runs against the REAL running API. Creates tagged accounts per role
 * directly in MongoDB (fast, deterministic), logs in through HTTP,
 * and asserts every security boundary.
 *
 * RUN: npx ts-node src/scripts/e2e-negative-cases.ts
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import axios from 'axios';
import jwt from 'jsonwebtoken';

dotenv.config();

import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import Appointment from '../models/Appointment';
import Notification from '../models/Notification';
import Branch from '../models/Branch';
import Department from '../models/Department';
import Specialty from '../models/Specialty';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5000';
const TAG = Date.now();
const JWT_SECRET = process.env.JWT_SECRET || '';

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

function leaksInternals(body: any): boolean {
  const s = JSON.stringify(body)?.toLowerCase() || '';
  return s.includes('"stack"') || s.includes('mongoclient') || s.includes('at process.') || s.includes('bson');
}

async function main() {
  const uri = process.env.E2E_MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI required');
  await mongoose.connect(uri);

  const api = axios.create({ baseURL: BASE_URL, validateStatus: () => true });
  const pw = 'TestPass!12345';

  /* ---------- ARRANGE: one account per role (direct DB) ---------- */
  let branch = await Branch.findOne({ isActive: true });
  if (!branch) branch = await Branch.create({ name: `فرع ${TAG}`, city: 'القاهرة', isMain: true });
  let department = await Department.findOne({ isActive: true });
  if (!department) department = await Department.create({ name: `قسم ${TAG}`, branch: branch._id });
  let specialty = await Specialty.findOne({ isActive: true });
  if (!specialty) specialty = await Specialty.create({ name: `تخصص ${TAG}`, department: department._id });

  const mkUser = async (key: string, role: string, name: string) =>
    User.create({
      name,
      email: `${key}-${TAG}@test.local`,
      password: pw,
      role,
      phone: `010${String(TAG).slice(-8)}`,
      isVerified: true,
      isActive: true,
    });

  const admin = await mkUser('admin', 'hospital_admin', 'RBAC Admin');
  const receptionist = await mkUser('recep', 'receptionist', 'RBAC Reception');
  const nurse = await mkUser('nurse', 'nurse', 'RBAC Nurse');
  const accountant = await mkUser('acc', 'accountant', 'RBAC Accountant');
  const superAdmin = await mkUser('super', 'super_admin', 'RBAC Super');
  const doctorUser = await mkUser('doctor', 'doctor', 'RBAC Doctor');
  const patA = await mkUser('pata', 'patient', 'RBAC Patient A');
  const patB = await mkUser('patb', 'patient', 'RBAC Patient B');
  const patientA = await Patient.create({ user: patA._id, source: 'reception', mrn: `MRN-${TAG}-A` });
  const patientB = await Patient.create({ user: patB._id, source: 'reception', mrn: `MRN-${TAG}-B` });
  const rbacDoctor = await Doctor.create({
    user: doctorUser._id,
    specialtyRef: specialty._id,
    department: department._id,
    branch: branch._id,
    consultationFee: 100,
    slotDuration: 30,
    employmentStatus: 'active',
    isApproved: true,
  });

  const login = async (email: string) => {
    const r: any = await api.post('/api/auth/login', { email, password: pw });
    return { token: String(r.data?.token || ''), auth: { Authorization: `Bearer ${r.data?.token}` } };
  };
  const adminAuth = (await login(admin.email)).auth;
  const recAuth = (await login(receptionist.email)).auth;
  const nurseAuth = (await login(nurse.email)).auth;
  const accAuth = (await login(accountant.email)).auth;
  const supAuth = (await login(superAdmin.email)).auth;
  const docAuth = (await login(doctorUser.email)).auth;
  const aAuth = (await login(patA.email)).auth;
  const bAuth = (await login(patB.email)).auth;

  console.log('\n═══ RBAC: FINANCE ISOLATION ═══');
  check('doctor blocked from finance report', (await api.get('/api/finance/report', { headers: docAuth })).status === 403);
  /* Phase 8 retired /api/employees/salaries — the surface must be GONE (404),
     while payroll money moved behind hr.payroll.view grants */
  check('doctor blocked from salaries', [403, 404].includes((await api.get('/api/employees/salaries', { headers: docAuth })).status));
  check('doctor blocked from expenses list', (await api.get('/api/finance/expenses', { headers: docAuth })).status === 403);
  check('receptionist blocked from finance report', (await api.get('/api/finance/report', { headers: recAuth })).status === 403);
  check('receptionist blocked from salaries', [403, 404].includes((await api.get('/api/employees/salaries', { headers: recAuth })).status));
  check('nurse blocked from finance report', (await api.get('/api/finance/report', { headers: nurseAuth })).status === 403);

  console.log('\n═══ RBAC: CLINICAL AUTHORITY ═══');
  /* Doctor must never control the administrative lifecycle */
  const appt = await Appointment.create({
    doctor: rbacDoctor._id,
    patient: patientA._id,
    date: new Date(Date.now() + 7 * 24 * 3600 * 1000),
    startTime: '10:00',
    endTime: '10:30',
    status: 'confirmed',
    source: 'reception',
    amount: 100,
  });
  const approveTry = await api.put(`/api/appointments/${appt._id}/status`, { status: 'confirmed' }, { headers: docAuth });
  // already confirmed → transition rule fails first (from:[pending]) OR permission fails; both reject
  check('doctor cannot move confirmed→confirmed (approve path)', [400, 403].includes(approveTry.status), approveTry.data);
  const apptPending = await Appointment.create({
    doctor: rbacDoctor._id,
    patient: patientA._id,
    date: new Date(Date.now() + 7 * 24 * 3600 * 1000),
    startTime: '11:00',
    endTime: '11:30',
    status: 'pending',
    source: 'online',
    amount: 100,
  });
  const docApprove = await api.put(`/api/appointments/${apptPending._id}/status`, { status: 'confirmed' }, { headers: docAuth });
  check('doctor CANNOT approve a pending appointment', [400, 403].includes(docApprove.status), docApprove.data);
  const docCancel = await api.put(`/api/appointments/${apptPending._id}/status`, { status: 'cancelled' }, { headers: docAuth });
  check('doctor CANNOT cancel appointments', [400, 403].includes(docCancel.status), docCancel.data);
  const recApprove = await api.put(`/api/appointments/${apptPending._id}/status`, { status: 'confirmed' }, { headers: recAuth });
  check('receptionist CAN approve pending appointment', recApprove.status === 200, recApprove.data);

  console.log('\n═══ RBAC: PATIENT OWN-DATA ONLY ═══');
  const bSeesVisitsOfA = await api.get(`/api/visits/patient/${patientA._id}`, { headers: bAuth });
  check('patient B blocked from patient A clinical history (doctor-only route)', bSeesVisitsOfA.status === 403, bSeesVisitsOfA.status);
  const bStaffPatients = await api.get('/api/staff-patients?q=test', { headers: bAuth });
  check('patient cannot use staff patient directory', bStaffPatients.status === 403);
  const foreignAppt = await Appointment.create({
    doctor: rbacDoctor._id,
    patient: patientA._id,
    date: new Date(Date.now() + 7 * 24 * 3600 * 1000),
    startTime: '12:00',
    endTime: '12:30',
    status: 'confirmed',
    source: 'online',
    amount: 100,
  });
  const bCancelsA = await api.put(`/api/appointments/${foreignAppt._id}/cancel`, { reason: 'x' }, { headers: bAuth });
  check('patient B cannot cancel patient A appointment', [403, 404].includes(bCancelsA.status), bCancelsA.data);
  const notifA = await Notification.create({ user: patA._id, title: 't', message: 'm', type: 'appointment' });
  const bReadsA = await api.put(`/api/notifications/${notifA._id}/read`, {}, { headers: bAuth });
  check('IDOR fixed: patient B cannot mark patient A notification read', bReadsA.status === 404, bReadsA.data);
  const aReadsOwn = await api.put(`/api/notifications/${notifA._id}/read`, {}, { headers: aAuth });
  check('owner can still read own notification', aReadsOwn.status === 200, aReadsOwn.data);

  console.log('\n═══ RBAC: PLATFORM ROLE PROTECTION ═══');
  const empSuperTry = await api.post(
    '/api/employees',
    { name: 'X', position: 'موظف', createAccount: true, accountRole: 'super_admin', email: `sx-${TAG}@t.local`, accountPassword: pw },
    { headers: adminAuth }
  );
  check('hospital_admin cannot create super_admin account', empSuperTry.status === 400, empSuperTry.data);
  const empAdminTry = await api.post(
    '/api/employees',
    { name: 'X', position: 'موظف', createAccount: true, accountRole: 'hospital_admin', email: `ha-${TAG}@t.local`, accountPassword: pw },
    { headers: adminAuth }
  );
  check('hospital_admin cannot create hospital_admin account', empAdminTry.status === 400, empAdminTry.data);
  const supCreatesDoctor = await api.post(
    '/api/doctors-admin',
    { name: 'S', email: `supdoc-${TAG}@t.local`, password: pw },
    { headers: supAuth }
  );
  check('super_admin cannot create doctors (platform role stays narrow)', supCreatesDoctor.status === 403, supCreatesDoctor.status);
  const supAudit = await api.get('/api/audit-logs?page=1&limit=5', { headers: supAuth });
  check('super_admin retains audit access', supAudit.status === 200);
  const accAudit = await api.get('/api/audit-logs?page=1&limit=5', { headers: accAuth });
  check('accountant blocked from audit trail', accAudit.status === 403);

  console.log('\n═══ DUPLICATE BOOKING (sequential) ═══');
  const schedDays = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'].map((day) => ({
    day,
    isWorking: true,
    periods: [{ start: '09:00', end: '17:00' }],
    breaks: [],
  }));
  const schedPut = await api.put(`/api/doctors-admin/${rbacDoctor._id}/schedule`, { days: schedDays, slotDuration: 30 }, { headers: adminAuth });
  check('doctor weekly schedule saved', [200, 201].includes(schedPut.status), schedPut.data);
  /* Pick the first hospital-WORKING day ≥ tomorrow — Friday closures etc.
     would otherwise make the booking flaky depending on run weekday */
  const { default: HospitalSettings } = await import('../models/HospitalSettings');
  const settings: any = await HospitalSettings.getSingleton().catch(() => null);
  const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  let future = new Date(Date.now() + 1 * 24 * 3600 * 1000);
  for (let i = 0; i < 14; i += 1) {
    const d = new Date(Date.now() + (i + 1) * 24 * 3600 * 1000);
    const dayName = DAY_NAMES[d.getDay()];
    const hospitalDay: any = settings?.workingHours?.find((w: any) => w.day === dayName);
    if (!hospitalDay || hospitalDay.isWorking !== false) {
      future = d;
      break;
    }
  }
  const ymd = future.toISOString().slice(0, 10);
  const first = await api.post(
    '/api/appointments/reception',
    { patientId: String(patientA._id), doctorId: String(rbacDoctor._id), date: ymd, startTime: '13:00' },
    { headers: recAuth }
  );
  const second = await api.post(
    '/api/appointments/reception',
    { patientId: String(patientB._id), doctorId: String(rbacDoctor._id), date: ymd, startTime: '13:00' },
    { headers: recAuth }
  );
  check('first booking succeeds', first.status === 201, first.data);
  check('duplicate same-slot booking rejected with conflict', [409, 400].includes(second.status), second.data);

  console.log('\n═══ DOUBLE CANCELLATION ═══');
  const cancelable = await Appointment.create({
    doctor: rbacDoctor._id,
    patient: patientA._id,
    date: new Date(Date.now() + 7 * 24 * 3600 * 1000),
    startTime: '14:00',
    endTime: '14:30',
    status: 'confirmed',
    source: 'reception',
    amount: 100,
  });
  const c1 = await api.put(`/api/appointments/${cancelable._id}/status`, { status: 'cancelled', cancellationReason: 't' }, { headers: recAuth });
  const c2 = await api.put(`/api/appointments/${cancelable._id}/status`, { status: 'cancelled' }, { headers: recAuth });
  check('first cancellation succeeds', c1.status === 200, c1.data);
  check('double cancellation rejected', [400, 409].includes(c2.status), c2.data);

  console.log('\n═══ AUTHENTICATION EDGE CASES ═══');
  check('missing token → 401', (await api.get('/api/appointments/all')).status === 401);
  const garbage = await api.get('/api/appointments/all', { headers: { Authorization: 'Bearer not.a.jwt' } });
  check('garbage JWT → 401', garbage.status === 401);
  const wrongSecret = jwt.sign({ id: String(admin._id), role: 'hospital_admin' }, 'attacker-secret', { expiresIn: '1h' });
  check('wrong-signature JWT → 401', (await api.get('/api/appointments/all', { headers: { Authorization: `Bearer ${wrongSecret}` } })).status === 401);
  const expired = jwt.sign({ id: String(admin._id), role: 'hospital_admin' }, JWT_SECRET, { expiresIn: '-1h' });
  check('expired JWT → 401', (await api.get('/api/appointments/all', { headers: { Authorization: `Bearer ${expired}` } })).status === 401);
  const badLogin = await api.post('/api/auth/login', { email: admin.email, password: 'wrong-password' });
  /* Security property: wrong password never authenticates.
     401/400 = credential rejection; 429 = brute-force limiter firing (also safe). */
  check('wrong password rejected', ![200, 201].includes(badLogin.status) && !(badLogin.data as any)?.token, badLogin.status);

  console.log('\n═══ ERROR HANDLING SAFETY ═══');
  const castErr = await api.put('/api/appointments/not-a-valid-id/status', { status: 'cancelled' }, { headers: recAuth });
  check('invalid ObjectId → safe 400', castErr.status === 400 && !leaksInternals(castErr.data), castErr.data);
  const missingDoc = await api.get(`/api/staff-patients/507f1f77bcf86cd799439011`, { headers: adminAuth });
  check('missing resource → 404', missingDoc.status === 404);
  const badBody = await api.post('/api/auth/register', { name: '', email: 'bad', password: '123' });
  check('validation error → 400 safe', badBody.status === 400 && !leaksInternals(badBody.data));
  const dupEmail = await api.post('/api/auth/register', { name: 'دوب', email: admin.email, password: 'password123', phone: `01555${String(TAG).slice(-5)}` });
  check('duplicate email → friendly 400/409, no internals', [400, 409].includes(dupEmail.status) && !leaksInternals(dupEmail.data), dupEmail.data);
  const deepProbe = await api.get('/api/dashboard/summary', { headers: docAuth });
  check('role dashboard responds safely for doctor', deepProbe.status === 200 && !leaksInternals(deepProbe.data));

  console.log('\n═══ TELEGRAM FAILURE RESILIENCE (§10) ═══');
  /* Give patient A an unreachable Telegram chat id; prescription creation
     must still succeed and persist everything. */
  const patADoc = await Patient.findById(patientA._id);
  const patAUserId = patADoc!.user as mongoose.Types.ObjectId;
  await User.findByIdAndUpdate(patAUserId, { telegramChatId: Number(`9${String(TAG).slice(-9)}`) });
  const rx = await api.post(
    '/api/prescriptions',
    {
      patientId: String(patientA._id),
      items: [{ medication: 'إيبوبروفين', dosage: '400mg', frequency: 'مرة يومياً' }],
    },
    { headers: docAuth }
  );
  check('prescription created despite Telegram being unreachable', rx.status === 201, rx.data);
  const savedRx = await mongoose.connection.db!.collection('prescriptions').findOne({ _id: new mongoose.Types.ObjectId(String((rx.data as any)?.prescription?._id)) });
  check('prescription persisted to DB', !!savedRx);
  await new Promise((r) => setTimeout(r, 2500)); // allow background TG attempt to fail+log
  const serverStillUp = await api.get('/api/hospital/public/info');
  check('server still healthy after Telegram failure', serverStillUp.status === 200);

  /* ============================================================
     HR & PAYROLL NEGATIVES (§32) — money isolation + state guards
     ============================================================ */
  console.log('\n═══ RBAC/NEGATIVE: HR, LEAVE & PAYROLL ═══');
  const { default: Employee } = await import('../models/Employee');

  const unauthHr = await api.get('/api/hr/employees');
  check('unauthenticated /api/hr probe rejected (401)', unauthHr.status === 401, unauthHr.status);

  const supHr = await api.get('/api/hr/employees', { headers: supAuth });
  check('super_admin has NO HR surface (403)', supHr.status === 403, { s: supHr.status });

  const recCreateEmp = await api.post('/api/hr/employees', { name: 'X' }, { headers: recAuth });
  check('receptionist cannot create employees (403)', recCreateEmp.status === 403, recCreateEmp.status);

  const docPayroll = await api.get('/api/hr/payroll/records', { headers: docAuth });
  check('doctor cannot browse payroll records (403)', docPayroll.status === 403, docPayroll.status);

  const recContracts = await api.get('/api/hr/contracts', { headers: recAuth });
  check('receptionist cannot list contracts (403)', recContracts.status === 403, recContracts.status);

  const recReports = await api.get('/api/hr/reports/attendance', { headers: recAuth });
  check('receptionist locked out of HR reports (403)', recReports.status === 403, recReports.status);

  const badId = await api.get('/api/hr/employees/not-a-mongoid', { headers: adminAuth });
  check('invalid id param → validator shape 400', badId.status === 400 && badId.data?.errors !== undefined, { s: badId.status });

  /* Self-service employee profile for the receptionist account */
  const empR = await Employee.create({
    user: receptionist._id,
    employeeCode: `EMP-2026-${String(TAG).slice(-6).padStart(6, '0')}`,
    name: `HR-NEG-${TAG}`,
    employmentStatus: 'active',
    createdBy: admin._id as never,
  });

  const mkLt = await api.post(
    '/api/hr/leave-types',
    { code: `neg${String(TAG).slice(-5)}`, name: 'سنوية', paid: true },
    { headers: adminAuth }
  );
  const ltId = (mkLt.data as any)?.leaveType?._id;
  check('admin creates paid leave type for negative tests', [200, 201].includes(mkLt.status) && !!ltId, mkLt.data);

  const alloc = await api.post(
    '/api/hr/balances/allocate',
    { employee: String(empR._id), leaveTypeId: ltId, year: 2027, allocatedDays: 5 },
    { headers: adminAuth }
  );
  check('balance allocated (5 days / 2027)', [200, 201].includes(alloc.status), alloc.data);

  const pastTry = await api.post(
    '/api/hr/leave-requests',
    { leaveTypeId: ltId, startDate: '2020-01-01', endDate: '2020-01-05', reason: 'ماضٍ' },
    { headers: recAuth }
  );
  check('past-dated leave submission rejected', pastTry.status === 400, pastTry.data);

  const okReq = await api.post(
    '/api/hr/leave-requests',
    { leaveTypeId: ltId, startDate: '2027-03-01', endDate: '2027-03-05', reason: `سبب-${TAG}` },
    { headers: recAuth }
  );
  const lrId = (okReq.data as any)?.request?._id;
  check('future leave accepted within allocation', [200, 201].includes(okReq.status) && !!lrId, okReq.data);

  const overTry = await api.post(
    '/api/hr/leave-requests',
    { leaveTypeId: ltId, startDate: '2027-04-01', endDate: '2027-04-20', reason: `سبب-${TAG}` },
    { headers: recAuth }
  );
  check('submission beyond allocation → 409 LEAVE_BALANCE_EXCEEDED', overTry.status === 409 && (overTry.data as any)?.code === 'LEAVE_BALANCE_EXCEEDED', overTry.data);

  const overlapTry = await api.post(
    '/api/hr/leave-requests',
    { leaveTypeId: ltId, startDate: '2027-03-04', endDate: '2027-03-09', reason: `سبب-${TAG}` },
    { headers: recAuth }
  );
  check('overlapping leave range → 409 LEAVE_OVERLAP', overlapTry.status === 409 && (overlapTry.data as any)?.code === 'LEAVE_OVERLAP', overlapTry.data);

  const accApprove = await api.patch(`/api/hr/leave-requests/${lrId}/approve`, {}, { headers: accAuth });
  check('accountant cannot approve leave (finance lacks grant)', accApprove.status === 403, accApprove.status);

  /* Suspension must kill the linked login */
  const suspnUser = await mkUser('suspn', 'receptionist', 'RBAC Suspendee');
  const suspnEmp = await Employee.create({
    user: suspnUser._id,
    employeeCode: `EMP-2026-${String(TAG).slice(-6)}1`,
    name: `HR-SUSP-${TAG}`,
    employmentStatus: 'active',
    createdBy: admin._id as never,
  });
  const suspRes = await api.patch(
    `/api/hr/employees/${String(suspnEmp._id)}/status`,
    { status: 'suspended', reason: 'neg-proof' },
    { headers: adminAuth }
  );
  check('admin suspends employee via API', suspRes.status === 200, suspRes.data);
  const suspendedLogin = await api.post('/api/auth/login', { email: suspnUser.email, password: pw });
  check('suspended employee cannot log in anymore', ![200, 201].includes(suspendedLogin.status), suspendedLogin.status);

  /* Cancel via API FIRST so the service releases the pending reservation;
     deleting a PENDING request raw would corrupt the balance invariant */
  if (lrId) await api.patch(`/api/hr/leave-requests/${lrId}/cancel`, { cancellationReason: 'neg-cleanup' }, { headers: adminAuth });
  await (await import('../models/LeaveRequest')).default.deleteMany({ _id: lrId });
  await Employee.deleteMany({ name: { $in: [`HR-NEG-${TAG}`, `HR-SUSP-${TAG}`] } });

  console.log('\n══════════════════════════════════');
  console.log(`NEGATIVE/RBAC RESULT: ${passed} passed, ${failed} failed`);
  failures.forEach((f) => console.log(`  - ${f}`));

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('💥 crashed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
