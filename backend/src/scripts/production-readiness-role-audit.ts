import dotenv from 'dotenv';
import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';
import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { getPermissionsForRole, ROLE_PERMISSIONS } from '../constants/permissions';

dotenv.config();

const API = process.env.E2E_API_URL || 'http://localhost:5000/api';
const PASSWORD = 'DrZoneAudit!2026';
const roles = Object.keys(ROLE_PERMISSIONS);
let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail?: unknown): void {
  if (condition) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL ${name}`, detail === undefined ? '' : JSON.stringify(detail));
  }
}

function client(token?: string): AxiosInstance {
  return axios.create({
    baseURL: API,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    validateStatus: () => true,
  });
}

async function main(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(mongoUri);

  const tokens = new Map<string, string>();
  const users = await User.find({ email: /^production-audit\..+@test\.invalid$/ }).select('email role').lean();
  check('exactly one audit user per implemented role', users.length === roles.length && new Set(users.map((user) => user.role)).size === roles.length, users);

  for (const role of roles) {
    const user = users.find((candidate) => candidate.role === role);
    check(`${role} fixture exists`, Boolean(user));
    if (!user) continue;
    const response = await axios.post(`${API}/auth/login`, { email: user.email, password: PASSWORD }, { validateStatus: () => true });
    check(`${role} can authenticate`, response.status === 200 && Boolean(response.data?.token), response.status);
    if (response.data?.token) {
      tokens.set(role, response.data.token);
      const me = await client(response.data.token).get('/auth/me');
      check(`${role} /auth/me returns same role`, me.status === 200 && me.data?.user?.role === role, me.data);
      check(`${role} receives role-derived permissions`, JSON.stringify(me.data?.user?.permissions || []) === JSON.stringify(getPermissionsForRole(role)), me.data?.user?.permissions);
    }
  }

  const unauth = client();
  check('missing token rejected', (await unauth.get('/appointments/all')).status === 401);
  check('malformed token rejected', (await client('not.a.jwt').get('/appointments/all')).status === 401);
  check('invalid ObjectId rejected safely', [400, 404].includes((await client(tokens.get('hospital_admin')).get('/staff-patients/not-an-id')).status));

  const patient = client(tokens.get('patient'));
  const doctor = client(tokens.get('doctor'));
  const accountant = client(tokens.get('accountant'));
  const receptionist = client(tokens.get('receptionist'));
  const pharmacist = client(tokens.get('pharmacist'));
  const superAdmin = client(tokens.get('super_admin'));

  check('patient blocked from finance', (await patient.get('/finance/report')).status === 403);
  check('doctor blocked from finance', (await doctor.get('/finance/report')).status === 403);
  check('nurse blocked from finance', (await client(tokens.get('nurse')).get('/finance/report')).status === 403);
  check('receptionist blocked from payroll', [403, 404].includes((await receptionist.get('/hr/payroll/records')).status));
  check('accountant blocked from audit logs', (await accountant.get('/audit-logs')).status === 403);
  check('super_admin blocked from operational HR', (await superAdmin.get('/hr/employees')).status === 403);
  check('pharmacist blocked from medication catalog writes', (await pharmacist.post('/medications', { name: 'unauthorized', genericName: 'unauthorized' })).status === 403);
  check('patient blocked from staff patient directory', (await patient.get('/staff-patients')).status === 403);
  check('doctor can access own doctor profile', (await doctor.get('/doctors/me')).status === 200);
  check('doctor cannot access staff-only pharmacy queue', (await doctor.get('/pharmacy/queue')).status === 403);
  check('patient can access own insurance policies endpoint safely', [200, 404].includes((await patient.get('/insurance/my-policies')).status));

  const malformedBodies = [
    { endpoint: '/auth/register', body: { name: '', email: 'invalid', password: '1' } },
    { endpoint: '/appointments', body: { doctorId: 'invalid', date: 'bad', startTime: 'bad' } },
  ];
  for (const probe of malformedBodies) {
    const response = await unauth.post(probe.endpoint, probe.body);
    check(`${probe.endpoint} malformed input is rejected`, [400, 401].includes(response.status), response.status);
  }

  const publicHealth = await unauth.get('/health');
  check('health endpoint is available', publicHealth.status === 200 && publicHealth.data?.status === 'OK', publicHealth.data);

  const patientCount = await Patient.countDocuments();
  const doctorCount = await Doctor.countDocuments();
  check('supporting fixture counts remain bounded', patientCount === 1 && doctorCount === 2, { patientCount, doctorCount });
  await mongoose.disconnect();

  console.log(`ROLE AUDIT RESULT: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
