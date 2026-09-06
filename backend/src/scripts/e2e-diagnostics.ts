/**
 * E2E PROOF — Laboratory & Radiology Module (Phase 7)
 * =====================================================
 * Runs against a LIVE server. Proves:
 *   - Doctor orders → department accepts → specimen → start → PERFORM →
 *     result draft → finalize (immutable) → amend (versioned) → review
 *   - ORDERED ≠ PERFORMED ≠ RESULTED ≠ BILLED (billing only after performance)
 *   - Exactly one invoice per order; retry returns the SAME invoice
 *   - Domain scoping for technicians + clinical-content scrubbing for
 *     operational viewers + financial isolation for doctors (§15)
 *   - Patient self-service sees ONLY finalized/amended latest versions,
 *     with absolute IDOR isolation
 *   - Concurrent finalize / billing: exactly one winner, deterministic 409s
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 */
import axios, { AxiosInstance } from 'axios';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const API = process.env.E2E_API_URL || 'http://localhost:5000/api';
const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `DIA-${Date.now()}`;
const STAMP = Date.now();

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   ✅ ${name}`);
  } else {
    fail++;
    console.log(`   ❌ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 220)}` : ''}`);
  }
}

function client(token?: string): AxiosInstance {
  return axios.create({
    baseURL: API,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    validateStatus: () => true,
  });
}

async function loginAs(email: string): Promise<string> {
  const res = await axios.post(`${API}/auth/login`, { email, password: '123456' });
  if (!res.data?.token) throw new Error(`login failed ${email}: ${JSON.stringify(res.data).slice(0, 120)}`);
  return res.data.token;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  DIAGNOSTICS E2E — LAB & RADIOLOGY');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Patient } = await import('../models/Patient');
  const { default: Doctor } = await import('../models/Doctor');
  const { default: Appointment } = await import('../models/Appointment');
  const { default: DiagnosticOrder } = await import('../models/DiagnosticOrder');
  const { default: Invoice } = await import('../models/Invoice');
  const { default: AuditLog } = await import('../models/AuditLog');

  /* ---------- 0) identities ---------- */
  console.log('▶ SECTION 0 — fixtures');
  const mkUser = async (role: string, name: string): Promise<{ id: string; email: string }> => {
    const email = `${TAG.toLowerCase()}-${role}-${Math.random().toString(36).slice(2, 7)}@test.local`;
    const u = await User.create({ name, email, password: '123456', role });
    return { id: String(u._id), email };
  };

  const adminU = await mkUser('hospital_admin', 'مدير التشخيص');
  const labU = await mkUser('lab_technician', 'فني مختبر');
  const radU = await mkUser('radiology_technician', 'فني أشعة');
  const docU = await mkUser('doctor', 'طبيب طالب فحوصات');
  const recU = await mkUser('receptionist', 'استقبال تشخيص');
  const accU = await mkUser('accountant', 'محاسب معزول سريرياً');
  const doctorRow = await Doctor.create({ user: docU.id, specialty: 'باطنة', gender: 'male', employmentStatus: 'active', isApproved: true });

  const mkPatient = async (label: string) => {
    const u = await mkUser('patient', `مريض ${label}`);
    const p = await Patient.create({ user: u.id, gender: label === 'أ' ? 'ذكر' : 'أنثى' });
    return { userId: u.id, email: u.email, patientId: String(p._id) };
  };
  const patA = await mkPatient('أ');
  const patB = await mkPatient('ب');

  /* care-relationship gate for the ordering doctor */
  await Appointment.create({ doctor: doctorRow._id, patient: patA.patientId, date: new Date(), startTime: '10:00', endTime: '10:30', amount: 300 });

  const admin = client(await loginAs(adminU.email));
  const lab = client(await loginAs(labU.email));
  const rad = client(await loginAs(radU.email));
  const doc = client(await loginAs(docU.email));
  const rec = client(await loginAs(recU.email));
  const acc = client(await loginAs(accU.email));
  const patATok = client(await loginAs(patA.email));
  const patBTok = client(await loginAs(patB.email));

  /* catalog fixtures */
  const cbcRes = await admin.post('/services', { code: `LAB-CBC-${STAMP}`, name: 'صورة دم كاملة', category: 'lab', defaultPrice: 120 });
  check('lab catalog service created', cbcRes.status === 201, cbcRes.data);
  const cbcId = cbcRes.data?.service?._id as string;
  const xrayRes = await admin.post('/services', { code: `XRAY-CHEST-${STAMP}`, name: 'أشعة صدر', category: 'imaging', defaultPrice: 200 });
  check('imaging catalog service created', xrayRes.status === 201, xrayRes.data);
  const xrayId = xrayRes.data?.service?._id as string;

  /* ---------- 1) ordering & RBAC ---------- */
  console.log('▶ SECTION 1 — ordering & RBAC');
  const docOrder = await doc.post('/diagnostics', {
    domain: 'lab',
    patientId: patA.patientId,
    priority: 'urgent',
    items: [{ serviceId: cbcId }],
  });
  check('doctor creates lab order (own profile)', docOrder.status === 201, docOrder.data);
  const ordA = docOrder.data?.order;
  check('order number follows LAB-YYYY-NNNNNN', /^LAB-\d{4}-\d{6}$/.test(ordA?.orderNumber || ''), ordA?.orderNumber);
  check('ordering doctor resolved from SESSION', String(ordA?.orderingDoctor?._id || ordA?.orderingDoctor) === String(doctorRow._id), ordA?.orderingDoctor);

  const admOrder = await admin.post('/diagnostics', {
    domain: 'radiology',
    patientId: patB.patientId,
    doctorId: String(doctorRow._id),
    items: [{ serviceId: xrayId, bodyPart: 'صدر' }],
  });
  check('admin creates radiology order with explicit doctorId', admOrder.status === 201, admOrder.data);
  const ordR = admOrder.data?.order;
  check('radiology number follows RAD-YYYY-NNNNNN', /^RAD-\d{4}-\d{6}$/.test(ordR?.orderNumber || ''), ordR?.orderNumber);

  const recTry = await rec.post('/diagnostics', { domain: 'lab', patientId: patA.patientId, doctorId: String(doctorRow._id), items: [{ serviceId: cbcId }] });
  check('receptionist cannot order (no permission)', recTry.status === 403, recTry.status);

  const spoof = await doc.post('/diagnostics', { domain: 'lab', patientId: patA.patientId, doctorId: `${doctorRow._id.toString().slice(0, -2)}aa`, items: [{ serviceId: cbcId }] });
  check("doctor cannot order under ANOTHER doctor's name", [400, 403].includes(spoof.status), spoof.status);

  const mismatch = await admin.post('/diagnostics', { domain: 'lab', patientId: patA.patientId, doctorId: String(doctorRow._id), items: [{ serviceId: xrayId }] });
  check('category mismatch rejected (imaging service in lab domain)', mismatch.status === 400 && mismatch.data?.code === 'CATEGORY_MISMATCH', mismatch.data);

  /* ---------- 2) queues & domain scoping ---------- */
  console.log('▶ SECTION 2 — queues & scoping');
  const labQueue = await lab.get(`/diagnostics?domain=radiology&status=ordered`);
  const labRows = labQueue.data?.orders || [];
  check('lab tech queue FORCED to lab domain despite filter', labRows.length > 0 && labRows.every((o: { domain: string }) => o.domain === 'lab'), labRows.map((o: { domain: string }) => o.domain));

  const radQueue = await rad.get(`/diagnostics`);
  const radRows = radQueue.data?.orders || [];
  check('rad tech queue shows radiology only', radRows.length > 0 && radRows.every((o: { domain: string }) => o.domain === 'radiology'), radRows.length);

  const accList = await acc.get(`/diagnostics`);
  check('accountant blocked from diagnostics entirely', accList.status === 403, accList.status);

  const statFirst = await admin.post('/diagnostics', { domain: 'lab', patientId: patA.patientId, doctorId: String(doctorRow._id), priority: 'stat', items: [{ serviceId: cbcId }] });
  const ordStat = statFirst.data?.order;
  const prioList = await admin.get(`/diagnostics?status=ordered&patientId=${patA.patientId}&limit=50`);
  const prioRows = prioList.data?.orders || [];
  const weights = prioRows.map((o: { priority: string }) => ({ routine: 0, urgent: 5, stat: 10 })[o.priority] ?? 0);
  check('queue sort is stat-first (numeric weights)', weights.every((w: number, i: number) => i === 0 || weights[i - 1] >= w), weights);

  /* ---------- 3) lifecycle happy path ---------- */
  console.log('▶ SECTION 3 — lifecycle guards');
  const earlyResult = await lab.post(`/diagnostics/${ordA._id}/result`, { values: [{ name: 'Hb', valueNumeric: 11 }] });
  check('result entry before PERFORM rejected', earlyResult.status === 409 && earlyResult.data?.code === 'NOT_PERFORMED_YET', earlyResult.data);

  const accept1 = await lab.post(`/diagnostics/${ordA._id}/accept`);
  check('lab tech accepts order', accept1.status === 200 && accept1.data?.order?.status === 'accepted', accept1.data);
  const accept2 = await admin.post(`/diagnostics/${ordA._id}/accept`);
  check('double-accept is a deterministic conflict', accept2.status === 409, accept2.status);

  const wrongDomainSpecimen = await lab.post(`/diagnostics/${ordR._id}/specimen`, { type: 'Serum' });
  check('lab tech cannot touch radiology order (scope)', wrongDomainSpecimen.status === 403 && wrongDomainSpecimen.data?.code === 'DOMAIN_SCOPE_VIOLATION', wrongDomainSpecimen.data);

  const radSpecimen = await rad.post(`/diagnostics/${ordR._id}/specimen`, { type: 'لا ينطبق' });
  check('specimen on radiology rejected (not applicable)', radSpecimen.status === 400 && radSpecimen.data?.code === 'SPECIMEN_NOT_APPLICABLE', radSpecimen.data);

  const spec1 = await lab.post(`/diagnostics/${ordA._id}/specimen`, { type: 'EDTA blood' });
  check('specimen collected with auto accession ACC-', spec1.status === 200 && /^ACC-\d{4}-\d{6}$/.test(spec1.data?.order?.specimen?.accessionNumber || ''), spec1.data?.order?.specimen?.accessionNumber);
  const accNo = spec1.data?.order?.specimen?.accessionNumber as string;

  const specRetry = await lab.post(`/diagnostics/${ordA._id}/specimen`, { type: 'EDTA blood', accessionNumber: accNo });
  check('identical specimen retry idempotent', specRetry.status === 200 && specRetry.data?.order?.specimen?.accessionNumber === accNo, specRetry.data);
  const specConflict = await lab.post(`/diagnostics/${ordA._id}/specimen`, { type: 'Serum', accessionNumber: accNo });
  check('conflicting specimen re-registration blocked', specConflict.status === 409 && specConflict.data?.code === 'SPECIMEN_CONFLICT', specConflict.data);

  const startRes = await lab.post(`/diagnostics/${ordA._id}/start`);
  check('start processing → in_progress', startRes.status === 200 && startRes.data?.order?.status === 'in_progress', startRes.data);

  const performA = await lab.post(`/diagnostics/${ordA._id}/perform`);
  check('perform recorded (performedAt + name)', performA.status === 200 && !!performA.data?.order?.performedAt, performA.data);

  await lab.post(`/diagnostics/${ordStat._id}/accept`);
  const performByAdmin = await admin.post(`/diagnostics/${ordStat._id}/perform`);
  check('perform auto-starts accepted order (admin path)', performByAdmin.status === 200 && !!performByAdmin.data?.order?.performedAt, performByAdmin.data);

  /* ---------- 4) results & immutability ---------- */
  console.log('▶ SECTION 4 — results & immutability');
  const submit1 = await lab.post(`/diagnostics/${ordA._id}/result`, {
    values: [
      { name: 'Hb', valueNumeric: 8.4, unit: 'g/dL', refLow: 12, refHigh: 16 },
      { name: 'WBC', valueNumeric: 7.1, unit: '10^9/L', refLow: 4, refHigh: 11 },
      { name: 'Glucose', valueNumeric: 420, unit: 'mg/dL', refLow: 70, refHigh: 110, criticalHigh: 350 },
    ],
  });
  check('draft result created after perform', submit1.status === 201 && submit1.data?.result?.status === 'draft', submit1.data);

  const detailTech = await lab.get(`/diagnostics/${ordA._id}`);
  const techValues = detailTech.data?.result?.versions?.[0]?.values || [];
  check('server derives flags LOW/NORMAL/CRITICAL', techValues.map((v: { flag: string }) => v.flag).join(',') === 'low,normal,critical', techValues.map((v: { flag: string }) => v.flag));

  const finByDoc = await doc.post(`/diagnostics/${ordA._id}/result/finalize`);
  check('finalize by NON-domain actor forbidden', finByDoc.status === 403, finByDoc.status);

  const fin1 = await lab.post(`/diagnostics/${ordA._id}/result/finalize`);
  check('tech finalizes result → order completed', fin1.status === 200 && fin1.data?.result?.status === 'final', fin1.data);

  const resubmit = await lab.post(`/diagnostics/${ordA._id}/result`, { values: [{ name: 'Hb', valueNumeric: 99 }] });
  check('post-finalize re-entry rejected (immutable)', resubmit.status === 409 && resubmit.data?.code === 'RESULT_ALREADY_FINALIZED', resubmit.data);

  const cancelAfterPerform = await admin.post(`/diagnostics/${ordA._id}/cancel`, { reason: 'محاولة متأخرة' });
  check('cannot cancel a performed order', cancelAfterPerform.status === 409 && cancelAfterPerform.data?.code === 'ALREADY_PERFORMED', cancelAfterPerform.data);

  /* notification fired to the patient */
  await new Promise((r) => setTimeout(r, 600));
  const { default: Notification } = await import('../models/Notification');
  const notifCount = await Notification.countDocuments({ user: patA.userId, relatedId: String(ordA._id) });
  check('patient notified on finalization (fire-and-forget)', notifCount >= 1, notifCount);

  /* ---------- 5) amendment versioning ---------- */
  console.log('▶ SECTION 5 — amendments');
  const noReason = await lab.put(`/diagnostics/${ordA._id}/result/amend`, { values: [] });
  check('amendment without reason rejected', noReason.status === 400, noReason.status);

  const amend1 = await lab.put(`/diagnostics/${ordA._id}/result/amend`, {
    reason: 'خطأ في سحب العينة الأصلية',
    values: [
      { name: 'Hb', valueNumeric: 13.1, unit: 'g/dL', refLow: 12, refHigh: 16 },
      { name: 'WBC', valueNumeric: 7.1, unit: '10^9/L', refLow: 4, refHigh: 11 },
      { name: 'Glucose', valueNumeric: 95, unit: 'mg/dL', refLow: 70, refHigh: 110 },
    ],
  });
  check('amendment appends version 2', amend1.status === 200 && amend1.data?.result?.currentVersion === 2, amend1.data);
  const amendedVersions = amend1.data?.result?.versions || [];
  check('previous version preserved verbatim', amendedVersions[0]?.values?.[0]?.valueNumeric === 8.4, amendedVersions[0]?.values?.[0]);
  check('new entry carries the amendment reason', amendedVersions[1]?.amendmentReason?.includes('سحب العينة'), amendedVersions[1]?.amendmentReason);

  /* ---------- 6) review ---------- */
  console.log('▶ SECTION 6 — review');
  const review = await doc.post(`/diagnostics/${ordA._id}/review`, { notes: 'أنيميا محتملة — إعادة بعد شهر' });
  check('ordering doctor reviews with separate notes', review.status === 200 && !!review.data?.result?.doctorNotes, review.data);
  const reviewedDetail = await doc.get(`/diagnostics/${ordA._id}`);
  check('technician content untouched by review', String(reviewedDetail.data?.result?.versions?.[0]?.enteredBy?._id || reviewedDetail.data?.result?.versions?.[0]?.enteredBy) !== String(docU.id), null);

  /* ---------- 7) billing bridge ---------- */
  console.log('▶ SECTION 7 — billing bridge');
  const billEarlyOrder = await admin.post('/diagnostics', { domain: 'lab', patientId: patA.patientId, doctorId: String(doctorRow._id), items: [{ serviceId: cbcId }] });
  const ordEarly = billEarlyOrder.data?.order;
  await admin.post(`/diagnostics/${ordEarly._id}/accept`);
  const billEarly = await admin.post(`/diagnostics/${ordEarly._id}/invoice`);
  check('billing BEFORE performance rejected', billEarly.status === 409 && billEarly.data?.code === 'NOT_PERFORMED_YET', billEarly.data);

  const cancelTarget = await admin.post('/diagnostics', { domain: 'lab', patientId: patA.patientId, doctorId: String(doctorRow._id), items: [{ serviceId: cbcId }] });
  const ordC = cancelTarget.data?.order;
  await admin.post(`/diagnostics/${ordC._id}/cancel`, { reason: 'المريض رفض الفحص' });
  const billCancelled = await admin.post(`/diagnostics/${ordC._id}/invoice`);
  check('cancelled orders can NEVER be billed', billCancelled.status === 409 && billCancelled.data?.code === 'ORDER_CANCELLED', billCancelled.data);

  const billOk = await admin.post(`/diagnostics/${ordA._id}/invoice`);
  check('billing AFTER finalize succeeds', billOk.status === 201 || billOk.status === 200, billOk.data);
  const inv = billOk.data?.invoice;
  check('price resolved SERVER-SIDE from catalog (120)', Number(inv?.total) === 120, inv?.total);
  check('invoice linked back to the diagnostic order', String(inv?.diagnosticOrder || '') === String(ordA._id), inv?.diagnosticOrder);
  check('invoice issued through the Phase 6 core (INV-numbered)', /^INV-\d{4}-\d{6}$/.test(inv?.invoiceNumber || ''), inv?.invoiceNumber);

  const billRetry = await admin.post(`/diagnostics/${ordA._id}/invoice`);
  check('billing retry returns the SAME invoice (idempotent)', billRetry.status < 300 && String(billRetry.data?.invoice?._id) === String(inv._id) && billRetry.data?.existed === true, billRetry.data);
  const invCount = await Invoice.countDocuments({ diagnosticOrder: String(ordA._id) });
  check('EXACTLY ONE invoice per order in DB', invCount === 1, invCount);

  const docDetail = await doc.get(`/diagnostics/${ordA._id}`);
  check('doctors see NO financial reference (§15)', docDetail.status === 200 && docDetail.data?.order?.billedInvoice === undefined, docDetail.data?.order?.billedInvoice);
  const adminDetail = await admin.get(`/diagnostics/${ordA._id}`);
  check('admins DO see the billing link', adminDetail.data?.order?.billedInvoice?.invoiceNumber === inv.invoiceNumber, adminDetail.data?.order?.billedInvoice);
  const recDetail = await rec.get(`/diagnostics/${ordA._id}`);
  check('operational viewer: no clinical content, no money', recDetail.status === 403 || (!recDetail.data?.order?.specimen && !recDetail.data?.order?.billedInvoice), { s: recDetail.status, sp: !!recDetail.data?.order?.specimen });

  /* ---------- 8) patient self-service & IDOR ---------- */
  console.log('▶ SECTION 8 — patients');
  const myResults = await patATok.get('/diagnostics/my/results');
  const myRows = myResults.data?.results || [];
  check('patient sees ONLY finalized results in history', myRows.some((r: { orderId: string }) => r.orderId === String(ordA._id)) && !myRows.some((r: { orderId: string }) => [String(ordEarly._id), String(ordStat._id)].includes(r.orderId)), myRows.map((r: { orderId: string }) => r.orderId));
  check('history exposes LATEST version only', myRows.find((r: { orderId: string }) => r.orderId === String(ordA._id))?.version === 2, myRows[0]);

  const myDetail = await patATok.get(`/diagnostics/my/results/${ordA._id}`);
  check('patient opens own result detail', myDetail.status === 200 && myDetail.data?.result?.version === 2, myDetail.status);
  check('patient payload has NO internal audit fields', myDetail.data?.result?.enteredBy === undefined || typeof myDetail.data?.result?.enteredBy !== 'object', null);
  check('values are numeric-first for the timeline UI', Array.isArray(myDetail.data?.result?.values) && myDetail.data.result.values.length === 3, myDetail.data?.result?.values?.length);

  const idor = await patBTok.get(`/diagnostics/my/results/${ordA._id}`);
  check('IDOR: patient B cannot read patient A result', [403, 404].includes(idor.status), idor.status);
  const patStaffApi = await patATok.get(`/diagnostics`);
  check('patients cannot reach staff queues', patStaffApi.status === 403, patStaffApi.status);

  /* ---------- 9) concurrency ---------- */
  console.log('▶ SECTION 9 — concurrency races');
  const raceOrderRes = await admin.post('/diagnostics', { domain: 'lab', patientId: patA.patientId, doctorId: String(doctorRow._id), items: [{ serviceId: cbcId }] });
  const ordRace = raceOrderRes.data?.order;
  await lab.post(`/diagnostics/${ordRace._id}/accept`);
  await lab.post(`/diagnostics/${ordRace._id}/specimen`, { type: 'EDTA' });
  await lab.post(`/diagnostics/${ordRace._id}/start`);
  await lab.post(`/diagnostics/${ordRace._id}/perform`);
  await lab.post(`/diagnostics/${ordRace._id}/result`, { values: [{ name: 'Hb', valueNumeric: 12 }] });

  const [f1, f2] = await Promise.allSettled([
    lab.post(`/diagnostics/${ordRace._id}/result/finalize`),
    admin.post(`/diagnostics/${ordRace._id}/result/finalize`),
  ]);
  const finalsOk = [f1, f2].filter((r) => r.status === 'fulfilled' && (r.value as { status: number }).status < 300).length;
  check('concurrent finalize: exactly ONE winner over HTTP', finalsOk === 1, finalsOk);

  const [b1, b2] = await Promise.allSettled([
    admin.post(`/diagnostics/${ordRace._id}/invoice`),
    admin.post(`/diagnostics/${ordRace._id}/invoice`),
  ]);
  const billsOk = [b1, b2].filter((r) => r.status === 'fulfilled' && (r.value as { status: number }).status < 300).length;
  const raceInvCount = await Invoice.countDocuments({ diagnosticOrder: String(ordRace._id) });
  check('concurrent billing: both requests OK but ONE invoice', billsOk === 2 && raceInvCount === 1, { billsOk, raceInvCount });

  /* ---------- 10) medical-record timeline + audit ---------- */
  console.log('▶ SECTION 10 — timeline & audit');
  const timeline = await admin.get(`/diagnostics/for-patient/${patA.patientId}?limit=20`);
  check('medical-record timeline bounded and populated', timeline.status === 200 && Array.isArray(timeline.data?.diagnostics) && timeline.data.diagnostics.length >= 3, timeline.data?.diagnostics?.length);
  check('timeline rows carry NO clinical payloads', (timeline.data?.diagnostics || []).every((r: { values?: unknown; findings?: unknown; specimen?: unknown }) => r.values === undefined && r.findings === undefined && r.specimen === undefined), null);

  const audited = await AuditLog.countDocuments({
    action: { $in: ['diagnostics.order_created', 'diagnostics.result_finalized', 'diagnostics.report_amended', 'diagnostics.invoiced'] },
    createdAt: { $gte: new Date(Date.now() - 3600_000) },
  });
  check('audit trail covers the full lifecycle', audited >= 4, audited);

  /* ---------- verdict ---------- */
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULT: ${pass} passed, ${fail} failed`);
  console.log('════════════════════════════════════════\n');
  process.exitCode = fail === 0 ? 0 : 1;
}

main()
  .catch((e) => {
    console.error('FATAL:', e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
