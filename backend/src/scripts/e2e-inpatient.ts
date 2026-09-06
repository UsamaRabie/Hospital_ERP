/**
 * E2E PROOF — Inpatient Management (Phase 16)
 * =====================================================================
 * Runs against a LIVE server (:5000). Proves, via the real /api/inpatient
 * HTTP surface:
 *   - Wards/Rooms/Beds catalogue + bed availability board
 *   - Admission requests (create → approve → reject) with RBAC
 *   - Atomic bed admission + duplicate-admission rejection
 *   - Attending/consulting doctor + nurse assignment
 *   - On-leave / return / admission cancel (bed freed)
 *   - Transfers (request → approve → complete) incl. conflict rejection
 *   - Clinical charting: encounters, progress notes, vitals, medication
 *   - Discharge: plan → summary → sign → process (bed freed, LOS computed)
 *   - Analytics dashboard + occupancy
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 * Run:     npx ts-node src/scripts/e2e-inpatient.ts
 */
import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const E2E_MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `IPE2E-${Date.now()}`;

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) { pass++; console.log(`[  PASS  ] ${name}`); }
  else { fail++; console.log(`[  FAIL  ] ${name}${detail !== undefined ? `: ${JSON.stringify(detail).slice(0, 240)}` : ''}`); }
}

function client(token?: string): AxiosInstance {
  return axios.create({ baseURL: API, headers: token ? { Authorization: `Bearer ${token}` } : {}, validateStatus: () => true });
}

async function loginAs(email: string, password = 'Admin@123456'): Promise<string> {
  const res = await axios.post(`${API}/auth/login`, { email, password });
  if (!res.data?.token) throw new Error(`login failed ${email}: ${JSON.stringify(res.data).slice(0, 120)}`);
  return res.data.token;
}

async function main(): Promise<void> {
  await mongoose.connect(E2E_MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  INPATIENT MANAGEMENT E2E (Phase 16)');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Branch } = await import('../models/Branch');
  const { default: Patient } = await import('../models/Patient');
  const { default: Doctor } = await import('../models/Doctor');
  const { default: Employee } = await import('../models/Employee');
  const { default: Medication } = await import('../models/Medication');
  const { default: InpatientAdmission } = await import('../models/InpatientAdmission');
  const { default: Bed } = await import('../models/Bed');

  const mkUser = async (role: string, name: string): Promise<{ id: string; email: string }> => {
    const email = `ipe-${TAG.toLowerCase()}-${role}-${Math.random().toString(36).slice(2, 7)}@test.local`;
    const u = await User.create({ name, email, password: 'Admin@123456', role, isVerified: true, isActive: true });
    return { id: String(u._id), email };
  };

  /* ── SECTION 0 — fixtures ────────────────────────────────────────── */
  console.log('▶ SECTION 0 — fixtures');
  const adminU = await mkUser('hospital_admin', 'مدير التنويم');
  const nurseU = await mkUser('nurse', 'ممرض تنويم');
  const docU = await mkUser('doctor', 'طبيب تنويم');
  const recU = await mkUser('receptionist', 'موظف استقبال');
  const branch = await Branch.create({ name: 'فرع المركزي', code: `MAIN-${TAG.slice(-6)}`, isActive: true });
  const branchId = String(branch._id);

  const mkPatient = async (name: string, gender: 'ذكر' | 'أنثى'): Promise<string> => {
    const u = await mkUser('patient', name);
    const p = await Patient.create({ user: u.id, mrn: `MRN-IPE-${Math.random().toString(36).slice(2, 7)}`, source: 'system', gender });
    patientDocIds.push(String(p._id));
    return String(p._id);
  };
  const patientDocIds: string[] = [];
  const pA = await mkPatient('مريض أول', 'ذكر');
  const pB = await mkPatient('مريضة ثانية', 'أنثى');
  const pC = await mkPatient('مريض ثالث', 'ذكر');

  const doc = await Doctor.create({ user: docU.id, specialty: 'باطنة', gender: 'male', qualifications: [], certifications: [], experience: 5, bio: '', clinicLocation: '', consultationFee: 100, slotDuration: 30, employmentStatus: 'active', isApproved: true, rating: 0, totalReviews: 0, totalPatients: 0, totalAppointments: 0, totalEarnings: 0, branch: branchId });
  const doc2U = await mkUser('doctor', 'طبيب استشاري');
  const doc2 = await Doctor.create({ user: doc2U.id, specialty: 'جراحة', gender: 'male', qualifications: [], certifications: [], experience: 10, bio: '', clinicLocation: '', consultationFee: 200, slotDuration: 30, employmentStatus: 'active', isApproved: true, rating: 0, totalReviews: 0, totalPatients: 0, totalAppointments: 0, totalEarnings: 0, branch: branchId });
  _docA = String(doc._id);
  _docB = String(doc2._id);
  const nurseEmp = await Employee.create({ user: nurseU.id, employeeCode: `IP-${TAG.slice(-6)}`, name: 'ممرض تنويم', employmentStatus: 'active', createdBy: adminU.id, branch: branchId });
  const med = await Medication.create({ code: `MED-IPE-${TAG.slice(-5)}`, genericName: 'باراسيتامول', dosageForm: 'tablet', route: 'oral', active: true, requiresPrescription: true, controlled: false });

  const admin = client(await loginAs(adminU.email));
  const nurse = client(await loginAs(nurseU.email));
  const doctor = client(await loginAs(docU.email));
  const reception = client(await loginAs(recU.email));

  /* ── SECTION 1 — wards / rooms / beds ─────────────────────────────── */
  console.log('\n▶ SECTION 1 — wards, rooms, beds');
  const wardRes = await admin.post('/inpatient/wards', { wardCode: 'GEN', name: 'جناح عام', branch: branchId, wardType: 'general', floor: 1 });
  check('create ward', wardRes.status === 201 || wardRes.status === 200, wardRes.data);
  const wardId = wardRes.data?.ward?._id || wardRes.data?.ward?.id;
  check('ward returned id', !!wardId, wardRes.data);

  // Non-manager (receptionist) cannot create ward → RBAC
  const rbWard = await reception.post('/inpatient/wards', { wardCode: 'XX', name: 'غير مصرح', branch: branchId });
  check('receptionist CANNOT create ward (RBAC)', rbWard.status === 403, rbWard.status);

  const listWards = await admin.get('/inpatient/wards');
  const wardItems = (listWards.data as { items?: unknown[] }).items || [];
  check('list wards contains created ward', wardItems.some((w: any) => w._id === wardId || w.id === wardId), listWards.data);

  const roomRes = await admin.post('/inpatient/rooms', { roomNumber: '101', ward: wardId, capacity: 2, roomType: 'double' });
  const roomId = roomRes.data?.room?._id || roomRes.data?.room?.id;
  check('create room', roomRes.status === 201 || roomRes.status === 200, roomRes.data);

  const bedA = await admin.post('/inpatient/beds', { bedNumber: '101-A', room: roomId, bedType: 'general' });
  const bedB = await admin.post('/inpatient/beds', { bedNumber: '101-B', room: roomId, bedType: 'general' });
  const bedId = bedA.data?.bed?._id || bedA.data?.bed?.id;
  const bedIdB = bedB.data?.bed?._id || bedB.data?.bed?.id;
  check('create bed A', !!bedId, bedA.data);
  check('create bed B', !!bedIdB, bedB.data);

  const boardRes = await admin.get('/inpatient/beds/availability');
  const board = (boardRes.data as { board?: unknown[] }).board || [];
  const busyBefore = board.map((w: any) => ({ ward: w.name, free: w.stats?.availableBeds }));
  check('availability board lists ward', board.some((w: any) => w.stats?.availableBeds >= 2), boardRes.data);

  const hasBedView = await nurse.get('/inpatient/beds/availability');
  check('nurse can view availability', hasBedView.status === 200, hasBedView.status);

  /* ── SECTION 2 — admission requests + RBAC ────────────────────────── */
  console.log('\n▶ SECTION 2 — admission requests');
  const reqRes = await reception.post('/inpatient/requests', { patient: pA, reason: 'حمى مستمرة بحاجة للمتابعة', branch: branchId, admissionType: 'planned', priority: 'routine' });
  const reqId = reqRes.data?.request?._id || reqRes.data?.request?.id;
  check('receptionist creates admission request', !!reqId, reqRes.data);

  // Only approver (admin) can approve; nurse lacks approve → RBAC
  const nurseApprove = await nurse.patch(`/inpatient/requests/${reqId}/approve`);
  check('nurse CANNOT approve request (RBAC)', nurseApprove.status === 403, nurseApprove.status);

  const apprRes = await admin.patch(`/inpatient/requests/${reqId}/approve`);
  check('admin approves request', (apprRes.data as { request?: { status?: string } }).request?.status === 'approved', apprRes.data);

  const reqRej = await admin.post('/inpatient/requests', { patient: pC, reason: 'طلب سيتم رفضه للاختبار', branch: branchId });
  const reqRejId = reqRej.data?.request?._id || reqRej.data?.request?.id;
  const rej = await admin.patch(`/inpatient/requests/${reqRejId}/reject`, { reason: 'لا يوجد سرير متاح' });
  check('reject request', (rej.data as { request?: { status?: string } }).request?.status === 'rejected', rej.data);

  /* duplicate active admission request guard — checked after admission below */


  /* ── SECTION 3 — admission (atomic bed claim) ─────────────────────── */
  console.log('\n▶ SECTION 3 — admissions');
  const admit1 = await admin.post('/inpatient/admissions', {
    patient: pA, branch: branchId, bed: bedId, admissionReason: 'متابعة حالة حمى', admissionRequest: reqId, admissionType: 'planned', priority: 'routine',
    admittingDoctor: doc2Id(), attendingDoctor: docId(),
  });
  const admId1 = admit1.data?.admission?._id || admit1.data?.admission?.id;
  check('admit patient A', admit1.status === 201 || admit1.status === 200, admit1.data);

  // Same bed cannot be claimed again
  const admitDupBed = await admin.post('/inpatient/admissions', { patient: pB, branch: branchId, bed: bedId, admissionReason: 'محاولة شغل نفس السرير' });
  check('same bed double-claim rejected', admitDupBed.status === 409 || admitDupBed.status === 400, admitDupBed.status);

  // Same patient cannot be admitted twice while active
  const admitDupPatient = await admin.post('/inpatient/admissions', { patient: pA, branch: branchId, bed: bedIdB, admissionReason: 'محاولة تنويم مكرر' });
  check('double admission for same active patient rejected', admitDupPatient.status === 409 || admitDupPatient.status === 400, admitDupPatient.status);

  const admit2 = await admin.post('/inpatient/admissions', { patient: pB, branch: branchId, bed: bedIdB, admissionReason: 'متابعة بعد عملية', admissionType: 'planned' });
  const admId2 = admit2.data?.admission?._id || admit2.data?.admission?.id;
  check('admit patient B to second bed', !!admId2, admit2.data);

  // patient A now has an active admission → a new request for them is rejected
  const dupReq = await reception.post('/inpatient/requests', { patient: pA, reason: 'محاولة تكرار طلب لمريض منوم فعلاً', branch: branchId });
  check('duplicate request for active admitted patient rejected', dupReq.status === 409, dupReq.status);

  const listAdm = await admin.get('/inpatient/admissions', { params: { status: 'admitted' } });
  const admItems = (listAdm.data as { items?: unknown[] }).items || [];
  check('active admissions listed', admItems.length >= 2, admItems.length);

  /* attending / consulting doctor */
  const setDoc = await admin.patch(`/inpatient/admissions/${admId1}/attending-doctor`, { doctorId: doc2Id() });
  check('assign attending doctor', (setDoc.data as { admission?: { attendingDoctor?: unknown } }).admission?.attendingDoctor != null, setDoc.data);

  const consultAdmin = await admin.patch(`/inpatient/admissions/${admId1}/consulting-doctor`, { doctorId: docId() });
  check('add consulting doctor (different from attending)', !!(consultAdmin.data as { admission?: { consultingDoctors?: unknown[] } }).admission?.consultingDoctors?.length, consultAdmin.data);

  // consulting == attending → error
  const consultSame = await admin.patch(`/inpatient/admissions/${admId1}/consulting-doctor`, { doctorId: doc2Id() });
  check('adding consulting doctor equal to attending rejected', consultSame.status === 400 || consultSame.status === 409, consultSame.status);

  /* nurse assignment */
  const assignNurse = await admin.patch(`/inpatient/admissions/${admId1}/nurse`, { employeeId: String(nurseEmp._id), role: 'primary_nurse', shift: 'morning' });
  check('assign nurse', !!(assignNurse.data as { assignment?: unknown }).assignment, assignNurse.data);

  /* on-leave / return */
  const onLeave = await admin.patch(`/inpatient/admissions/${admId1}/on-leave`);
  check('set on-leave', (onLeave.data as { admission?: { status?: string } }).admission?.status === 'on_leave', onLeave.data);
  const ret = await admin.patch(`/inpatient/admissions/${admId1}/return`);
  check('return from leave', (ret.data as { admission?: { status?: string } }).admission?.status === 'admitted', ret.data);

  /* ── SECTION 4 — transfers ────────────────────────────────────────── */
  console.log('\n▶ SECTION 4 — transfers');
  const room2 = await admin.post('/inpatient/rooms', { roomNumber: '102', ward: wardId, capacity: 1, roomType: 'single' });
  const roomId2 = room2.data?.room?._id || room2.data?.room?.id;
  const bedCres = await admin.post('/inpatient/beds', { bedNumber: '102-C', room: roomId2, bedType: 'general' });
  const bedIdC = bedCres.data?.bed?._id || bedCres.data?.bed?.id;
  const tReq = await admin.post('/inpatient/transfers', { admission: admId1, toBed: bedIdC, reason: 'نقل لقرب من الاستقبال' });
  const tId = tReq.data?.transfer?._id || tReq.data?.transfer?.id;
  check('request transfer', !!tId, tReq.data);

  const tAppr = await admin.patch(`/inpatient/transfers/${tId}/approve`);
  check('approve transfer', (tAppr.data as { transfer?: { status?: string } }).transfer?.status === 'approved', tAppr.data);

  const tCompl = await admin.patch(`/inpatient/transfers/${tId}/complete`);
  check('complete transfer', (tCompl.data as { transfer?: { status?: string } }).transfer?.status === 'completed', tCompl.data);

  const after = await admin.get(`/inpatient/admissions/${admId1}`);
  check('admission moved to destination bed', (after.data as { admission?: { bed?: { bedNumber?: string } } }).admission?.bed?.bedNumber === '102-C', after.data);

  // transfer to an occupied bed must fail
  const tBad = await admin.post('/inpatient/transfers', { admission: admId1, toBed: bedIdB, reason: 'محاولة نقل لسرير مشغول' });
  check('transfer to occupied bed rejected', tBad.status === 409 || tBad.status === 400, tBad.status);

  /* ── SECTION 5 — clinical ─────────────────────────────────────────── */
  console.log('\n▶ SECTION 5 — clinical charting');
  const enc = await doctor.post('/inpatient/encounters', { admission: admId1, encounterType: 'round', chiefComplaint: 'تحسن عام', assessment: 'مستقر', plan: 'متابعة' });
  check('create encounter', !!(enc.data as { encounter?: unknown }).encounter, enc.data);

  const encList = await doctor.get('/inpatient/encounters', { params: { admissionId: admId1 } });
  check('list encounters', ((encList.data as { items?: unknown[] }).items || []).length >= 1, encList.data);

  const note = await doctor.post('/inpatient/progress-notes', { admission: admId1, subjective: 'لا شكوى', objective: 'علامات طبيعية', assessment: 'مستقر', plan: 'استمرار' });
  check('create progress note', !!(note.data as { note?: unknown }).note, note.data);
  const noteId = note.data?.note?._id || note.data?.note?.id;
  const finalize = await admin.patch(`/inpatient/progress-notes/${noteId}/finalize`);
  check('finalize progress note', (finalize.data as { note?: { status?: string } }).note?.status === 'finalized', finalize.data);

  const vital = await nurse.post('/inpatient/vitals', { admission: admId1, temperature: 37, heartRate: 78, bloodPressureSystolic: 120, bloodPressureDiastolic: 80, oxygenSaturation: 98 });
  check('record vital', !!(vital.data as { vital?: unknown }).vital, vital.data);

  const vLatest = await admin.get('/inpatient/vitals/latest', { params: { admissionId: admId1 } });
  check('latest vitals', (vLatest.data as { vital?: unknown }).vital != null, vLatest.data);

  const medSched = await admin.post('/inpatient/medications', { admission: admId1, medication: String(med._id), dose: '500', unit: 'mg', route: 'PO' });
  const medId = medSched.data?.administration?._id || medSched.data?.administration?.id;
  check('schedule medication', !!medId, medSched.data);

  const medAdmin = await admin.patch(`/inpatient/medications/${medId}/administer`);
  check('administer medication', (medAdmin.data as { administration?: { status?: string } }).administration?.status === 'administered', medAdmin.data);

  const medAgain = await admin.patch(`/inpatient/medications/${medId}/administer`);
  check('re-administer scheduled dose rejected', medAgain.status === 409, medAgain.status);

  const medList = await admin.get('/inpatient/medications', { params: { admissionId: admId1 } });
  check('list medication administrations', ((medList.data as { items?: unknown[] }).items || []).length >= 1, medList.data);

  /* ── SECTION 6 — discharge ────────────────────────────────────────── */
  console.log('\n▶ SECTION 6 — discharge');
  const plan = await admin.put(`/inpatient/discharge-plan/${admId1}`, { dischargeReadiness: 'ready', followUpRequired: true, followUpInstructions: 'مراجعة خلال أسبوع' });
  check('upsert discharge plan', !!(plan.data as { plan?: unknown }).plan, plan.data);

  const sumCreate = await admin.post('/inpatient/discharge-summaries', { admission: admId1, dischargeDisposition: 'home', admissionDiagnosis: 'حمى', dischargeDiagnosis: 'تعافى', hospitalCourse: 'تحسن تدريجي', conditionAtDischarge: 'مستقر' });
  const sumId = sumCreate.data?.summary?._id || sumCreate.data?.summary?.id;
  check('create discharge summary', !!sumId, sumCreate.data);

  // must sign before discharge
  const preDischarge = await admin.post(`/inpatient/admissions/${admId1}/discharge`, { disposition: 'home' });
  check('discharge without signed summary blocked', preDischarge.status === 409 || preDischarge.status === 400, preDischarge.status);

  const sign = await admin.patch(`/inpatient/discharge-summaries/${sumId}/sign`);
  check('sign discharge summary', (sign.data as { summary?: { status?: string } }).summary?.status === 'signed', sign.data);

  const discharge = await admin.post(`/inpatient/admissions/${admId1}/discharge`, { disposition: 'home' });
  const dAdm = discharge.data?.admission;
  check('process discharge', dAdm?.status === 'discharged', discharge.data);
  check('LOS computed on discharge', typeof dAdm?.lengthOfStayDays === 'number' && dAdm.lengthOfStayDays >= 0, dAdm);

  // bed freed after discharge
  const bedAfter = await Bed.findById(bedIdC).lean();
  check('discharged bed released & available', bedAfter?.status === 'available' && !bedAfter?.currentAdmission, bedAfter);

  const board2 = ((await admin.get('/inpatient/beds/availability')).data as { board?: any[] }).board || [];
  const freeAfter = board2.find((w: any) => w.id === wardId)?.stats?.availableBeds;
  check('availability board reflects freed bed', Number(freeAfter) >= 1, freeAfter);

  /* ── SECTION 7 — analytics ────────────────────────────────────────── */
  console.log('\n▶ SECTION 7 — analytics');
  const dash = await admin.get('/inpatient/analytics/dashboard');
  const dashData = dash.data as {
    occupancy?: { totals?: { totalBeds?: number; occupiedBeds?: number; occupancyRate?: number | null } };
    census?: { totalActiveAdmissions?: number };
    admissions?: { total?: number };
    discharges?: { total?: number };
  };
  check('dashboard returns occupancy totals', dashData.occupancy?.totals?.totalBeds != null, dashData);
  check('dashboard has admission volume', typeof dashData.admissions?.total === 'number', dashData);
  check('dashboard has discharge volume', typeof dashData.discharges?.total === 'number', dashData);
  check('dashboard has active census', typeof dashData.census?.totalActiveAdmissions === 'number', dashData);

  const occ = await admin.get('/inpatient/analytics/occupancy');
  check('occupancy analytics by ward', ((occ.data as { wards?: unknown[] }).wards || []).some((w: any) => w.name || w.wardCode), occ.data);

  /* accountant cannot view clinical, but can view billing analytics */
  const accU = await mkUser('accountant', 'محاسب');
  const accountant = client(await loginAs(accU.email));
  const accDash = await accountant.get('/inpatient/analytics/dashboard');
  check('accountant can view inpatient analytics', accDash.status === 200, accDash.status);
  const accClinical = await accountant.post('/inpatient/encounters', { admission: admId1, encounterType: 'round' });
  check('accountant CANNOT write clinical encounters', accClinical.status === 403, accClinical.status);

  /* cleanup test data */
  console.log('\n▶ cleanup');
  await Patient.deleteMany({ _id: { $in: patientDocIds } });
  await InpatientAdmission.deleteMany({ _id: { $in: [admId1, admId2].filter(Boolean) } });
  await User.deleteMany({ email: { $regex: '^ipe-' } });
  await Branch.deleteMany({ _id: branchId });

  await mongoose.disconnect();
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULT: ${pass} passed, ${fail} failed`);
  console.log('════════════════════════════════════════');
  if (fail > 0) process.exit(1);
}

/* The two doctor ids are referenced before definition in the script body;
 * hoisted helpers below provide them deterministically. */
let _docA: string | null = null;
let _docB: string | null = null;
function docId(): string {
  if (!_docA) throw new Error('docA not set');
  return _docA;
}
function doc2Id(): string {
  if (!_docB) throw new Error('docB not set');
  return _docB;
}

main().catch((e) => { console.error(e); process.exit(1); });
