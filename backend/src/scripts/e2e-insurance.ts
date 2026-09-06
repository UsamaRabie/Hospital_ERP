/**
 * E2E PROOF — Insurance (Phase 10)
 * =================================================
 * Runs against a LIVE server. Proves:
 *   - Company CRUD lifecycle
 *   - Plan CRUD lifecycle
 *   - Policy CRUD lifecycle
 *   - Eligibility check / latest / list
 *   - Claim lifecycle: draft → ready → submit → decide → cancel
 *   - Reports (summary, by-insurer)
 *   - Patient endpoints (my-policies, my-claims, my-claim detail)
 *   - Error paths (404, duplicate, invalid lifecycle transition)
 *   - RBAC enforcement (patient cannot create claim, doctor cannot decide claim)
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 */
import axios, { AxiosInstance } from 'axios';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const API = process.env.E2E_API_URL || 'http://localhost:5000/api';
const E2E_MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `INS-E2E-${Date.now()}`;
const STAMP = Date.now();

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`[  PASS  ] ${name}`);
  } else {
    fail++;
    console.log(`[  FAIL  ] ${name}${detail !== undefined ? `: ${JSON.stringify(detail).slice(0, 220)}` : ''}`);
  }
}

function client(token?: string): AxiosInstance {
  return axios.create({
    baseURL: API,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    validateStatus: () => true,
  });
}

async function loginAs(email: string, password = 'Admin@123456'): Promise<string> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const res = await axios.post(`${API}/auth/login`, { email, password }, { validateStatus: () => true });
    if (res.data?.token) return res.data.token;
    lastStatus = res.status;
    if (res.status !== 401) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`login failed ${email} (${lastStatus})`);
}

async function main(): Promise<void> {
  await mongoose.connect(E2E_MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  INSURANCE E2E');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Doctor } = await import('../models/Doctor');
  const { default: Patient } = await import('../models/Patient');
  const { default: InsuranceCompany } = await import('../models/InsuranceCompany');
  const { default: InsurancePlan } = await import('../models/InsurancePlan');
  const { default: InsurancePolicy } = await import('../models/InsurancePolicy');
  const { default: InsuranceClaim } = await import('../models/InsuranceClaim');
  const { default: Eligibility } = await import('../models/Eligibility');

  /* ── Seed test users directly in DB ────────────────────────────── */
  console.log('▶ SECTION 0 — fixtures');
  const mkUser = async (role: string, name: string, perms: string[] = []): Promise<{ id: string; email: string }> => {
    const email = `${TAG.toLowerCase()}-${role}-${Math.random().toString(36).slice(2, 7)}@test.local`;
    const u = await User.create({ name, email, password: 'Admin@123456', role, isVerified: true, isActive: true, permissions: perms });
    return { id: String(u._id), email };
  };

  const adminU = await mkUser('hospital_admin', 'مدير التأمين');
  const doctorU = await mkUser('doctor', 'طبيب تجريبي');
  const patientUser = await mkUser('patient', 'مريض تجريبي');
  await Doctor.create({ user: doctorU.id, specialty: 'باطنة', consultationFee: 100, slotDuration: 30, employmentStatus: 'active', isApproved: true });

  /* create patient profile linked to patient user */
  const patientProfile = await Patient.create({
    user: patientUser.id,
    source: 'self_registration',
  });
  const patientId = String(patientProfile._id);

  /* second patient for multi-policy tests */
  const patient2User = await mkUser('patient', 'مريض تجريبي 2');
  const patient2Profile = await Patient.create({
    user: patient2User.id,
    source: 'self_registration',
  });
  const patient2Id = String(patient2Profile._id);

  const adminToken = await loginAs(adminU.email);
  const admin = client(adminToken);

  const doctorToken = await loginAs(doctorU.email);
  const doctor = client(doctorToken);

  const patientToken = await loginAs(patientUser.email);
  const patientClient = client(patientToken);

  const patient2Token = await loginAs(patient2User.email);
  const patient2Client = client(patient2Token);

  let unauthed = client();

  /* ================================================================== */
  /* SECTION 1 — Authentication                                         */
  /* ================================================================== */
  console.log('▶ SECTION 1 — authentication');
  check('login as hospital_admin returns token', !!adminToken);

  let r = await unauthed.get('/insurance/companies');
  check('401 without token', r.status === 401, r.status);

  r = await patientClient.get('/insurance/companies');
  check('403 patient without insurance.view', r.status === 403, r.status);

  /* ================================================================== */
  /* SECTION 2 — Company CRUD                                           */
  /* ================================================================== */
  console.log('▶ SECTION 2 — company CRUD');
  const companyName = `شركة أ ${TAG}`;
  r = await admin.post('/insurance/companies', {
    name: companyName,
    licenseNumber: `LIC-${STAMP}`,
    contactName: 'أحمد محمد',
    phone: '+966500000001',
    email: `${TAG.toLowerCase()}@insurer.test`,
    address: 'الرياض',
  });
  check('create company → 201', r.status === 201, { s: r.status, d: r.data });
  const companyId: string = r.data?.data?._id ?? r.data?.data?.id;
  check('company has code', !!r.data?.data?.code, r.data?.data?.code);

  r = await admin.get('/insurance/companies');
  check('list companies → 200', r.status === 200 && Array.isArray(r.data?.data), r.status);

  r = await admin.get(`/insurance/companies/${companyId}`);
  check('get company by ID', r.status === 200 && r.data?.data?._id === companyId, r.status);

  r = await admin.put(`/insurance/companies/${companyId}`, { name: `${companyName} محدث`, phone: '+966500000002' });
  check('update company name', r.status === 200 && r.data?.data?.name?.includes('محدث'), r.data?.data?.name);

  r = await admin.patch(`/insurance/companies/${companyId}/toggle-active`, { isActive: false });
  check('deactivate company', r.status === 200 && r.data?.data?.isActive === false, r.data?.data?.isActive);

  r = await admin.patch(`/insurance/companies/${companyId}/toggle-active`, { isActive: true });
  check('reactivate company', r.status === 200 && r.data?.data?.isActive === true, r.data?.data?.isActive);

  r = await admin.get(`/insurance/companies/${companyId}/stats`);
  check('company stats → 200', r.status === 200 && typeof r.data?.data?.stats === 'object', r.status);

  /* duplicate name */
  r = await admin.post('/insurance/companies', { name: `${companyName} محدث`, phone: '12345' });
  check('duplicate company name → 409', r.status === 409, r.status);

  /* doctor cannot create company */
  r = await doctor.post('/insurance/companies', { name: 'مورد رفض' });
  check('doctor CANNOT create company (403)', r.status === 403, r.status);

  /* ── second company for multi-company tests ── */
  const company2Name = `شركة ب ${TAG}`;
  r = await admin.post('/insurance/companies', { name: company2Name, phone: '+966500000003' });
  check('create second company → 201', r.status === 201, r.status);
  const company2Id: string = r.data?.data?._id ?? r.data?.data?.id;

  /* ================================================================== */
  /* SECTION 3 — Plan CRUD                                              */
  /* ================================================================== */
  console.log('▶ SECTION 3 — plan CRUD');
  const planCode = `PLN-${STAMP % 100000}`;
  r = await admin.post('/insurance/plans', {
    insurer: companyId,
    name: `خطة ذهبية ${TAG}`,
    code: planCode,
    planType: 'premium',
    coveragePercent: 90,
    annualLimit: 100000,
    visitLimit: 50,
    deductible: 100,
    copay: 20,
  });
  check('create plan → 201', r.status === 201, { s: r.status, d: r.data });
  const planId: string = r.data?.data?._id ?? r.data?.data?.id;

  r = await admin.get('/insurance/plans', { params: { insurer: companyId } });
  check('list plans filtered by insurer', r.status === 200 && Array.isArray(r.data?.data), r.status);

  r = await admin.get(`/insurance/plans/${planId}`);
  check('get plan by ID', r.status === 200 && r.data?.data?._id === planId, r.status);

  r = await admin.put(`/insurance/plans/${planId}`, { coveragePercent: 85, notes: 'تم التحديث' });
  check('update plan coverage', r.status === 200 && r.data?.data?.coveragePercent === 85, r.data?.data?.coveragePercent);

  r = await admin.patch(`/insurance/plans/${planId}/toggle-active`, { isActive: false });
  check('deactivate plan', r.status === 200 && r.data?.data?.isActive === false, r.data?.data?.isActive);

  r = await admin.patch(`/insurance/plans/${planId}/toggle-active`, { isActive: true });
  check('reactivate plan', r.status === 200 && r.data?.data?.isActive === true, r.data?.data?.isActive);

  /* duplicate plan code for same insurer */
  r = await admin.post('/insurance/plans', { insurer: companyId, name: 'خطة مكررة', code: planCode, planType: 'basic', coveragePercent: 70 });
  check('duplicate plan code → 409', r.status === 409, r.status);

  /* plan for second company */
  r = await admin.post('/insurance/plans', { insurer: company2Id, name: `خطة فضية ${TAG}`, code: `PLN2-${STAMP % 100000}`, planType: 'standard', coveragePercent: 80 });
  check('create plan for second company → 201', r.status === 201, r.status);
  const plan2Id: string = r.data?.data?._id ?? r.data?.data?.id;

  /* plan with non-existent insurer → 404 */
  r = await admin.post('/insurance/plans', { insurer: '000000000000000000000000', name: 'خطة وهمية', code: 'FAKE', planType: 'basic', coveragePercent: 50 });
  check('plan for non-existent insurer → 404', r.status === 404, r.status);

  /* ================================================================== */
  /* SECTION 4 — Policy CRUD                                            */
  /* ================================================================== */
  console.log('▶ SECTION 4 — policy CRUD');
  const now = new Date();
  const futureDate = new Date(now.getTime() + 365 * 86400_000);
  const pastDate = new Date(now.getTime() - 10 * 86400_000);

  r = await admin.post('/insurance/policies', {
    patient: patientId,
    insurer: companyId,
    plan: planId,
    memberNumber: `MEM-${STAMP}`,
    holderName: 'أحمد حامل البوليصة',
    relationship: 'self',
    effectiveFrom: now.toISOString(),
    effectiveTo: futureDate.toISOString(),
    coveragePercent: 90,
  });
  check('create policy → 201', r.status === 201, { s: r.status, d: r.data });
  const policyId: string = r.data?.data?._id ?? r.data?.data?.id;
  check('policy has active status', r.data?.data?.status === 'active', r.data?.data?.status);

  r = await admin.get('/insurance/policies', { params: { patient: patientId } });
  check('list policies filtered by patient', r.status === 200 && Array.isArray(r.data?.data), r.status);

  r = await admin.get(`/insurance/policies/${policyId}`);
  check('get policy by ID', r.status === 200 && r.data?.data?._id === policyId, r.status);

  r = await admin.put(`/insurance/policies/${policyId}`, { holderName: 'أحمد محدث', priority: 2 });
  check('update policy holder name', r.status === 200 && r.data?.data?.holderName?.includes('محدث'), r.data?.data?.holderName);

  /* patient policies endpoint */
  r = await admin.get(`/insurance/policies/patient/${patientId}`);
  check('get patient policies → 200', r.status === 200 && Array.isArray(r.data?.data), r.status);

  /* second policy for patient 2 */
  r = await admin.post('/insurance/policies', {
    patient: patient2Id,
    insurer: company2Id,
    plan: plan2Id,
    memberNumber: `MEM2-${STAMP}`,
    holderName: 'محمد حامل البوليصة',
    relationship: 'self',
    effectiveFrom: now.toISOString(),
    effectiveTo: futureDate.toISOString(),
  });
  check('create second policy → 201', r.status === 201, r.status);
  const policy2Id: string = r.data?.data?._id ?? r.data?.data?.id;

  /* expired policy for error tests */
  r = await admin.post('/insurance/policies', {
    patient: patientId,
    insurer: companyId,
    plan: planId,
    memberNumber: `MEM-EXP-${STAMP}`,
    holderName: 'بوليصة منتهية',
    effectiveFrom: new Date(now.getTime() - 365 * 86400_000).toISOString(),
    effectiveTo: pastDate.toISOString(),
  });
  check('create expired policy → 201', r.status === 201, r.status);
  const expiredPolicyId: string = r.data?.data?._id ?? r.data?.data?.id;

  /* policy with non-existent patient → 404 */
  r = await admin.post('/insurance/policies', {
    patient: '000000000000000000000000',
    insurer: companyId,
    plan: planId,
    memberNumber: 'X',
    holderName: 'وهمي',
    effectiveFrom: now.toISOString(),
    effectiveTo: futureDate.toISOString(),
  });
  check('policy for non-existent patient → 404', r.status === 404, r.status);

  /* policy with invalid date range → 400 */
  r = await admin.post('/insurance/policies', {
    patient: patientId,
    insurer: companyId,
    plan: planId,
    memberNumber: `MEM-INV-${STAMP}`,
    holderName: 'تواريخ خاطئة',
    effectiveFrom: futureDate.toISOString(),
    effectiveTo: now.toISOString(),
  });
  check('policy with inverted dates → 400', r.status === 400, r.status);

  /* ================================================================== */
  /* SECTION 5 — Eligibility                                            */
  /* ================================================================== */
  console.log('▶ SECTION 5 — eligibility');
  r = await admin.post('/insurance/eligibility', {
    patientId,
    policyId,
    status: 'eligible',
    notes: 'أهلي的良好',
  });
  check('check eligibility → 201', r.status === 201, { s: r.status, d: r.data });
  const eligId: string = r.data?.data?._id ?? r.data?.data?.id;
  check('eligibility status is eligible', r.data?.data?.status === 'eligible', r.data?.data?.status);

  r = await admin.get('/insurance/eligibility/latest', { params: { patientId, policyId } });
  check('get latest eligibility', r.status === 200 && r.data?.data?.status === 'eligible', r.status);

  r = await admin.get('/insurance/eligibility', { params: { patient: patientId } });
  check('list eligibilities', r.status === 200 && Array.isArray(r.data?.data), r.status);

  /* check eligibility for expired policy → should be expired */
  r = await admin.post('/insurance/eligibility', {
    patientId,
    policyId: expiredPolicyId,
  });
  check('eligibility for expired policy → expired', r.status === 201 && r.data?.data?.status === 'expired', r.data?.data?.status);

  /* eligibility with non-existent patient → 404 */
  r = await admin.post('/insurance/eligibility', {
    patientId: '000000000000000000000000',
    policyId,
    status: 'eligible',
  });
  check('eligibility for non-existent patient → 404', r.status === 404, r.status);

  /* ================================================================== */
  /* SECTION 6 — Claim lifecycle                                        */
  /* ================================================================== */
  console.log('▶ SECTION 6 — claim lifecycle');

  /* create claim from services */
  r = await admin.post('/insurance/claims', {
    patientId,
    policyId,
    eligibilityId: eligId,
    lines: [
      { lineType: 'service', descriptionSnapshot: 'استشارة طبية', quantity: 1, unitPrice: 200 },
      { lineType: 'medication', descriptionSnapshot: 'دواء باراسيتامول', quantity: 2, unitPrice: 15 },
    ],
    diagnosisCodes: ['J06.9'],
    notes: `مطالبة اختبار ${TAG}`,
  });
  check('create claim → 201', r.status === 201, { s: r.status, d: r.data });
  const claimId: string = r.data?.data?._id ?? r.data?.data?.id;
  check('claim has claimNumber', !!r.data?.data?.claimNumber, r.data?.data?.claimNumber);
  check('claim starts in draft', r.data?.data?.status === 'draft', r.data?.data?.status);
  check('claim totals computed (200 + 30 = 230)', r.data?.data?.totals?.totalBilled === 230, r.data?.data?.totals?.totalBilled);

  /* update draft */
  r = await admin.patch(`/insurance/claims/${claimId}/draft`, {
    lines: [
      { lineType: 'service', descriptionSnapshot: 'استشارة محدثة', quantity: 1, unitPrice: 250 },
      { lineType: 'diagnostic', descriptionSnapshot: 'تحاليل دم', quantity: 1, unitPrice: 80 },
      { lineType: 'medication', descriptionSnapshot: 'دواء أموكسيسيلين', quantity: 3, unitPrice: 10 },
    ],
    diagnosisCodes: ['J06.9', 'R50.9'],
  });
  check('update draft claim → 200', r.status === 200, r.status);
  check('claim status still draft', r.data?.data?.status === 'draft', r.data?.data?.status);
  check('claim totals updated (250 + 80 + 30 = 360)', r.data?.data?.totals?.totalBilled === 360, r.data?.data?.totals?.totalBilled);

  /* mark ready */
  r = await admin.patch(`/insurance/claims/${claimId}/ready`);
  check('mark claim ready → 200', r.status === 200 && r.data?.data?.status === 'ready', r.data?.data?.status);

  /* cannot update draft when ready */
  r = await admin.patch(`/insurance/claims/${claimId}/draft`, { notes: 'لا يمكن التعديل' });
  check('update draft when ready → 400', r.status === 400, r.status);

  /* submit */
  r = await admin.post(`/insurance/claims/${claimId}/submit`);
  check('submit claim → 200', r.status === 200 && r.data?.data?.status === 'submitted', r.data?.data?.status);
  check('submittedAt is set', !!r.data?.data?.submittedAt, r.data?.data?.submittedAt);

  /* cannot submit again */
  r = await admin.post(`/insurance/claims/${claimId}/submit`);
  check('re-submit claim → 400', r.status === 400, r.status);

  /* get claim */
  r = await admin.get(`/insurance/claims/${claimId}`);
  check('get claim by ID', r.status === 200 && r.data?.data?.claimNumber, r.status);

  /* list claims */
  r = await admin.get('/insurance/claims', { params: { status: 'submitted' } });
  check('list submitted claims', r.status === 200 && Array.isArray(r.data?.data), r.status);

  /* ── decide: approved ── */
  r = await admin.post(`/insurance/claims/${claimId}/decision`, {
    decision: 'approved',
    lines: [
      { approvedAmount: 250, rejectedAmount: 0, lineStatus: 'approved' },
      { approvedAmount: 80, rejectedAmount: 0, lineStatus: 'approved' },
      { approvedAmount: 30, rejectedAmount: 0, lineStatus: 'approved' },
    ],
    approvalReference: `REF-${STAMP}`,
  });
  check('approve claim → 200', r.status === 200 && r.data?.data?.status === 'approved', r.data?.data?.status);
  check('claim totals totalApproved = 360', r.data?.data?.totals?.totalApproved === 360, r.data?.data?.totals?.totalApproved);

  /* cannot decide again */
  r = await admin.post(`/insurance/claims/${claimId}/decision`, {
    decision: 'approved',
    lines: [{ approvedAmount: 0, rejectedAmount: 0, lineStatus: 'approved' }, { approvedAmount: 0, rejectedAmount: 0, lineStatus: 'approved' }, { approvedAmount: 0, rejectedAmount: 0, lineStatus: 'approved' }],
  });
  check('decide approved claim → 400', r.status === 400, r.status);

  /* ── second claim for partially_approved ── */
  r = await admin.post('/insurance/claims', {
    patientId,
    policyId,
    lines: [
      { lineType: 'service', descriptionSnapshot: 'عمليه جراحية', quantity: 1, unitPrice: 5000 },
    ],
    notes: 'مطالبة جزئية',
  });
  const claim2Id: string = r.data?.data?._id ?? r.data?.data?.id;
  await admin.patch(`/insurance/claims/${claim2Id}/ready`);
  await admin.post(`/insurance/claims/${claim2Id}/submit`);

  r = await admin.post(`/insurance/claims/${claim2Id}/decision`, {
    decision: 'partially_approved',
    lines: [
      { approvedAmount: 3000, rejectedAmount: 2000, lineStatus: 'partially_approved', rejectionReason: 'يُغطى 60% فقط' },
    ],
  });
  check('partially approve claim → 200', r.status === 200 && r.data?.data?.status === 'partially_approved', r.data?.data?.status);
  check('partial: totalApproved=3000', r.data?.data?.totals?.totalApproved === 3000, r.data?.data?.totals?.totalApproved);
  check('partial: totalRejected=2000', r.data?.data?.totals?.totalRejected === 2000, r.data?.data?.totals?.totalRejected);

  /* ── third claim for rejected ── */
  r = await admin.post('/insurance/claims', {
    patientId,
    policyId,
    lines: [
      { lineType: 'medication', descriptionSnapshot: 'دواء مرفوض', quantity: 1, unitPrice: 100 },
    ],
    notes: 'مطالبة مرفوضة',
  });
  const claim3Id: string = r.data?.data?._id ?? r.data?.data?.id;
  await admin.patch(`/insurance/claims/${claim3Id}/ready`);
  await admin.post(`/insurance/claims/${claim3Id}/submit`);

  r = await admin.post(`/insurance/claims/${claim3Id}/decision`, {
    decision: 'rejected',
    lines: [
      { approvedAmount: 0, rejectedAmount: 100, lineStatus: 'rejected', rejectionReason: 'الدواء غير مغطى' },
    ],
    notes: 'مرفوض تماماً',
  });
  check('reject claim → 200', r.status === 200 && r.data?.data?.status === 'rejected', r.data?.data?.status);
  check('rejected: totalRejected=100', r.data?.data?.totals?.totalRejected === 100, r.data?.data?.totals?.totalRejected);

  /* ── fourth claim for cancel ── */
  r = await admin.post('/insurance/claims', {
    patientId,
    policyId,
    lines: [
      { lineType: 'service', descriptionSnapshot: 'فحص عام', quantity: 1, unitPrice: 100 },
    ],
    notes: 'مطالبة للإلغاء',
  });
  const claim4Id: string = r.data?.data?._id ?? r.data?.data?.id;
  check('create claim for cancel → 201', r.status === 201, r.status);

  r = await admin.patch(`/insurance/claims/${claim4Id}/cancel`, { reason: 'خطأ في البيانات' });
  check('cancel draft claim → 200', r.status === 200 && r.data?.data?.status === 'cancelled', r.data?.data?.status);

  /* cannot re-cancel */
  r = await admin.patch(`/insurance/claims/${claim4Id}/cancel`, { reason: 'إعادة' });
  check('re-cancel cancelled claim → 400', r.status === 400, r.status);

  /* ================================================================== */
  /* SECTION 7 — Reports                                                */
  /* ================================================================== */
  console.log('▶ SECTION 7 — reports');
  r = await admin.get('/insurance/reports/summary');
  check('report summary → 200', r.status === 200 && typeof r.data?.data === 'object', r.status);
  check('summary has totalClaims', typeof r.data?.data?.totalClaims === 'number', r.data?.data?.totalClaims);

  r = await admin.get('/insurance/reports/summary', { params: { insurer: companyId } });
  check('summary filtered by insurer → 200', r.status === 200, r.status);

  r = await admin.get('/insurance/reports/by-insurer', { params: { insurer: companyId } });
  check('by-insurer report → 200', r.status === 200 && typeof r.data?.data === 'object', r.status);

  /* doctor cannot view financials (403) */
  r = await doctor.get('/insurance/reports/summary');
  check('doctor CANNOT view reports (403)', r.status === 403, r.status);

  /* ================================================================== */
  /* SECTION 8 — Patient endpoints                                      */
  /* ================================================================== */
  console.log('▶ SECTION 8 — patient endpoints');

  /* patient's own policies */
  r = await patientClient.get('/insurance/my-policies');
  check('patient: my-policies → 200', r.status === 200 && Array.isArray(r.data?.data), r.status);

  /* patient's own claims */
  r = await patientClient.get('/insurance/my-claims');
  check('patient: my-claims → 200', r.status === 200 && Array.isArray(r.data?.data), r.status);

  /* patient's own claim detail */
  r = await patientClient.get(`/insurance/my-claims/${claimId}`);
  check('patient: my-claim detail → 200', r.status === 200 && r.data?.data?.claimNumber, r.status);

  /* patient cannot see another patient's claim */
  r = await patient2Client.get(`/insurance/my-claims/${claimId}`);
  check('patient2 cannot see patient1 claim → 403', r.status === 403, r.status);

  /* patient's own policies from second client */
  r = await patient2Client.get('/insurance/my-policies');
  check('patient2: my-policies → 200', r.status === 200 && Array.isArray(r.data?.data), r.status);

  /* ================================================================== */
  /* SECTION 9 — Error paths                                            */
  /* ================================================================== */
  console.log('▶ SECTION 9 — error paths');

  /* get non-existent company */
  r = await admin.get('/insurance/companies/000000000000000000000000');
  check('get non-existent company → 404', r.status === 404, r.status);

  /* get non-existent plan */
  r = await admin.get('/insurance/plans/000000000000000000000000');
  check('get non-existent plan → 404', r.status === 404, r.status);

  /* get non-existent policy */
  r = await admin.get('/insurance/policies/000000000000000000000000');
  check('get non-existent policy → 404', r.status === 404, r.status);

  /* get non-existent claim */
  r = await admin.get('/insurance/claims/000000000000000000000000');
  check('get non-existent claim → 404', r.status === 404, r.status);

  /* update non-existent company → 404 */
  r = await admin.put('/insurance/companies/000000000000000000000000', { name: 'test' });
  check('update non-existent company → 404', r.status === 404, r.status);

  /* update non-existent plan → 404 */
  r = await admin.put('/insurance/plans/000000000000000000000000', { name: 'test' });
  check('update non-existent plan → 404', r.status === 404, r.status);

  /* create claim with expired policy → 400 */
  r = await admin.post('/insurance/claims', {
    patientId,
    policyId: expiredPolicyId,
    lines: [
      { lineType: 'service', descriptionSnapshot: 'خدمة', quantity: 1, unitPrice: 100 },
    ],
  });
  check('claim with expired policy → 400', r.status === 400, r.status);

  /* create claim with no lines → 400 */
  r = await admin.post('/insurance/claims', {
    patientId,
    policyId,
    lines: [],
  });
  check('claim with empty lines → 400', r.status === 400, r.status);

  /* claim with non-existent policy → 404 */
  r = await admin.post('/insurance/claims', {
    patientId,
    policyId: '000000000000000000000000',
    lines: [{ lineType: 'service', descriptionSnapshot: 'x', quantity: 1, unitPrice: 10 }],
  });
  check('claim with non-existent policy → 404', r.status === 404, r.status);

  /* mark ready on already submitted claim → 400 */
  r = await admin.patch(`/insurance/claims/${claimId}/ready`);
  check('mark ready on submitted claim → 400', r.status === 400, r.status);

  /* submit on approved claim → 400 */
  r = await admin.post(`/insurance/claims/${claimId}/submit`);
  check('submit on approved claim → 400', r.status === 400, r.status);

  /* ================================================================== */
  /* SECTION 10 — RBAC                                                  */
  /* ================================================================== */
  console.log('▶ SECTION 10 — RBAC');

  /* patient cannot create claim (no insurance.create_claim) */
  r = await patientClient.post('/insurance/claims', {
    patientId,
    policyId,
    lines: [{ lineType: 'service', descriptionSnapshot: 'x', quantity: 1, unitPrice: 10 }],
  });
  check('patient CANNOT create claim (403)', r.status === 403, r.status);

  /* patient cannot list claims via admin endpoint */
  r = await patientClient.get('/insurance/claims');
  check('patient CANNOT list all claims (403)', r.status === 403, r.status);

  /* doctor cannot decide claim (no insurance.decide_claim) */
  r = await doctor.post(`/insurance/claims/${claimId}/decision`, {
    decision: 'approved',
    lines: [{ approvedAmount: 0, rejectedAmount: 0, lineStatus: 'approved' }, { approvedAmount: 0, rejectedAmount: 0, lineStatus: 'approved' }, { approvedAmount: 0, rejectedAmount: 0, lineStatus: 'approved' }],
  });
  check('doctor CANNOT decide claim (403)', r.status === 403, r.status);

  /* doctor cannot create company */
  r = await doctor.post('/insurance/companies', { name: 'test' });
  check('doctor CANNOT create company (403)', r.status === 403, r.status);

  /* doctor cannot create plan */
  r = await doctor.post('/insurance/plans', { insurer: companyId, name: 'test', code: 'X', planType: 'basic', coveragePercent: 50 });
  check('doctor CANNOT create plan (403)', r.status === 403, r.status);

  /* Doctor does not receive insurance.view from the real role bundle. */
  r = await doctor.get('/insurance/companies');
  check('doctor CANNOT view companies (403)', r.status === 403, r.status);

  /* Doctor does not receive insurance.view from the real role bundle. */
  r = await doctor.get('/insurance/claims');
  check('doctor CANNOT view claims (403)', r.status === 403, r.status);

  /* ================================================================== */
  /* CLEANUP                                                            */
  /* ================================================================== */
  console.log('\n▶ CLEANUP');
  try {
    /* delete test claims first (they reference policies) */
    await InsuranceClaim.deleteMany({ notes: { $regex: new RegExp(TAG.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) } });
    /* delete eligibility records for our test patients */
    await Eligibility.deleteMany({ patient: { $in: [patientId, patient2Id] } });
    /* delete policies for our patients */
    await InsurancePolicy.deleteMany({ patient: { $in: [patientId, patient2Id] } });
    /* delete plans for our companies */
    await InsurancePlan.deleteMany({ insurer: { $in: [companyId, company2Id] } });
    /* delete companies */
    await InsuranceCompany.deleteMany({ _id: { $in: [companyId, company2Id] } });
    /* delete patient profiles */
    await Patient.deleteMany({ _id: { $in: [patientId, patient2Id] } });
    /* delete the doctor profile before its user */
    await Doctor.deleteMany({ user: doctorU.id });
    /* delete test users */
    await User.deleteMany({ email: { $regex: new RegExp(TAG.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) } });
    console.log('   cleanup complete');
  } catch (err) {
    console.error('   cleanup error:', err);
  }

  /* ── Summary ── */
  console.log('\n════════════════════════════════════════');
  console.log('  Insurance E2E Results');
  console.log('════════════════════════════════════════');
  console.log(`  Passed: ${pass}`);
  console.log(`  Failed: ${fail}`);
  console.log(`  Total:  ${pass + fail}`);
  console.log('════════════════════════════════════════\n');
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[e2e-insurance] FATAL:', err);
  process.exit(1);
});
