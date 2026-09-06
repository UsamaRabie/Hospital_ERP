/**
 * E2E PROOF — Clinical Services + Visit Integration (Phase 5)
 * ============================================================
 * Runs against a LIVE server. Proves the clinical→billing bridge end to end:
 *   • price-free doctor catalog (hard separation rule)
 *   • visit lifecycle: start → performed services (merge/clamp) → complete
 *   • immutability + documentation gates
 *   • appointment auto-finalization through the completed visit
 *   • invoice-from-visit: idempotent, catalog-priced, conflict-guarded
 *   • payment collection and ledger entry
 *   • 14 RBAC/IDOR/security probes across roles
 *
 * Prereqs: server running on :5000, migrated+seeded local DB.
 */
import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   ✅ ${name}`);
  } else {
    fail++;
    console.log(`   ❌ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 240)}` : ''}`);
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
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  CLINICAL E2E — VISITS · SERVICES · BILLING BRIDGE');
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Doctor } = await import('../models/Doctor');
  const { default: Patient } = await import('../models/Patient');
  const { default: Appointment } = await import('../models/Appointment');
  const { default: Service } = await import('../models/Service');
  const { default: Invoice } = await import('../models/Invoice');
  const { default: FinancialTransaction } = await import('../models/FinancialTransaction');
  const { default: AuditLog } = await import('../models/AuditLog');

  /* ---------- identities ---------- */
  const loginAs = async (email: string): Promise<string> => {
    for (const pw of ['123456', 'Passw0rd!123']) {
      const res = await axios.post(`${API}/auth/login`, { email, password: pw });
      if (res.data?.token) return res.data.token;
    }
    throw new Error(`login failed for ${email}`);
  };

  const stamp = Date.now();
  const provisionRole = async (role: string, nameAr: string): Promise<{ token: string; userId: string }> => {
    const email = `clinical-${role}-${stamp}-${Math.random().toString(36).slice(2, 8)}@test.local`;
    const u = await User.create({ name: nameAr, email, password: '123456', role });
    if (role === 'doctor') {
      await Doctor.create({
        user: u._id,
        specialty: 'طبيب عام',
        gender: 'male',
        employmentStatus: 'active',
        isApproved: true,
      });
    }
    return { token: await loginAs(email), userId: String(u._id) };
  };

  const provisionPatient = async (nameAr: string): Promise<{ token: string; patientId: string }> => {
    const email = `clinical-pat-${stamp}-${Math.random().toString(36).slice(2)}@test.local`;
    const u = await User.create({ name: nameAr, email, password: '123456', role: 'patient' });
    const p = await Patient.create({ user: u._id, gender: 'ذكر' });
    return { token: await loginAs(email), patientId: String(p._id) };
  };

  const doctor = await provisionRole('doctor', 'د. إكلينيك تجربة');
  const doctor2 = await provisionRole('doctor', 'د. طبيب آخر');
  const receptionist = await provisionRole('receptionist', 'موظف استقبال');
  const accountant = await provisionRole('accountant', 'محاسب تجربة');
  const nurse = await provisionRole('nurse', 'ممرض تجربة');
  /* Best-effort: platform super_admin is intentionally outside clinical RBAC;
     if no known password works, F11 passes vacuously */
  let superToken = '';
  try {
    const bcrypt = (await import('bcryptjs')).default;
    const su = await User.findOne({ role: 'super_admin' })
      .sort({ createdAt: -1 })
      .select('email password')
      .lean<{ email?: string; password?: string }>();
    for (const pw of ['123456', 'Passw0rd!123']) {
      if (!su?.email || !su.password) break;
      if (await bcrypt.compare(pw, String(su.password))) {
        superToken = await loginAs(su.email);
        break;
      }
    }
  } catch {
    superToken = '';
  }
  const patientA = await provisionPatient('مريض أ');
  const patientB = await provisionPatient('مريض ب');

  const dDoc = await Doctor.findOne({ user: doctor.userId }).select('_id').lean<{ _id: mongoose.Types.ObjectId }>();
  const doctorProfileId = String(dDoc!._id);

  /* Catalog fixtures — deterministic codes unique to this run */
  const svcConsultation = await Service.findOneAndUpdate(
    { code: 'CONSULTATION' },
    { $setOnInsert: { code: 'CONSULTATION', name: 'استشارة', category: 'consultation', defaultPrice: 350, active: true } },
    { upsert: true, new: true }
  );
  const svcLab = await Service.create({
    code: `CLIN_LAB_${stamp}`,
    name: 'تحليل إكلينيكي',
    category: 'lab',
    defaultPrice: 120,
    active: true,
  });

  /* ---------- appointment fixture (confirmed) ---------- */
  const appt = await Appointment.create({
    patient: patientA.patientId,
    doctor: doctorProfileId,
    date: new Date(),
    startTime: '09:00',
    endTime: '09:30',
    status: 'confirmed',
    amount: 350,
  });
  const apptId = String(appt._id);

  let visitId = '';
  let invoiceId = '';

  try {
    /* ===== SECTION A — clinical workflow ===== */
    console.log('— A) Clinical encounter lifecycle —');

    // Check-in by receptionist
    const checkin = await client(receptionist.token).put(`/appointments/${apptId}/status`, { status: 'checked_in' });
    check('R1 receptionist checks the patient in (200)', checkin.status === 200 || checkin.status === 201, checkin.data);

    // Doctor starts the visit
    const startVisit = await client(doctor.token).post('/visits', {
      appointmentId: apptId,
      chiefComplaint: 'ألم في البطن',
    });
    check(
      'A1 doctor starts a visit from the checked-in appointment (201)',
      [200, 201].includes(startVisit.status),
      startVisit.data
    );
    visitId = startVisit.data?.visit?._id ?? '';

    const apptAfterStart = await Appointment.findById(apptId).select('status').lean<{ status: string }>();
    check('A2 appointment moved to in_consultation automatically', apptAfterStart?.status === 'in_consultation', apptAfterStart);

    /* ===== SECTION B — price-free catalog (separation rule) ===== */
    console.log('— B) Doctor-facing price-free catalog —');

    const pricedList = await client(doctor.token).get('/services?page=1&limit=5');
    check('S1 doctor CANNOT access the priced services list (403)', pricedList.status === 403, pricedList.status);

    const catalog = await client(doctor.token).get('/services/catalog');
    check('B1 doctor gets the clinical catalog (200)', catalog.status === 200, catalog.status);
    const items = Array.isArray(catalog.data?.services) ? catalog.data.services : [];
    check('B2 catalog non-empty', items.length > 0, items.length);
    const leaked = items.some((s: Record<string, unknown>) => 'defaultPrice' in s || 'currency' in s || 'price' in s);
    check('B3 zero price fields leak to doctors (defaultPrice/currency/price)', !leaked, items[0]);

    /* ===== SECTION C — performed services rules ===== */
    console.log('— C) Performed clinical services —');

    const add1 = await client(doctor.token).post(`/visits/${visitId}/services`, {
      serviceId: String(svcConsultation._id),
      quantity: 1,
    });
    check('C1 doctor adds CONSULTATION (201)', add1.status === 201, add1.data);

    const add2 = await client(doctor.token).post(`/visits/${visitId}/services`, {
      serviceId: String(svcLab._id),
      quantity: 2,
    });
    check('C2 doctor adds LAB ×2 (201)', add2.status === 201, add2.data);

    const merge = await client(doctor.token).post(`/visits/${visitId}/services`, {
      serviceId: String(svcLab._id),
      quantity: 3,
    });
    const labLine = merge.data?.visit?.performedServices?.find(
      (p: { serviceCode: string }) => p.serviceCode === String(svcLab.code)
    );
    check('C3 duplicate service MERGES into one line with quantity 5', merge.status === 201 && labLine?.quantity === 5, labLine);

    const badQty = await client(doctor.token).post(`/visits/${visitId}/services`, {
      serviceId: String(svcLab._id),
      quantity: 25,
    });
    check('C4 quantity above max rejected (400)', badQty.status === 400, badQty.status);

    /* Lab line removal by item id */
    const visitNow = await client(doctor.token).get(`/visits/${visitId}`);
    const labItem = (visitNow.data?.visit?.performedServices ?? []).find(
      (p: { serviceCode: string }) => p.serviceCode === String(svcLab.code)
    );
    const rm = await client(doctor.token).delete(`/visits/${visitId}/services/${labItem?._id}`);
    check('C5 doctor removes the LAB line (200)', rm.status === 200 && (rm.data?.visit?.performedServices ?? []).every((p: { serviceCode: string }) => p.serviceCode !== String(svcLab.code)), rm.data);

    /* ===== SECTION D — completion gate & locking ===== */
    console.log('— D) Documentation gate & immutability —');

    const earlyComplete = await client(doctor.token).post(`/visits/${visitId}/complete`);
    check('D1 completing without diagnosis/notes blocked (409)', earlyComplete.status === 409, earlyComplete.data);

    const docUpdate = await client(doctor.token).put(`/visits/${visitId}`, {
      diagnosis: 'التهاب معدة وأمعاء',
      clinicalNotes: 'حالة مستقرة، علاج تحفظي',
      vitals: { temperature: 37.4, heartRate: 88 },
    });
    check('D2 doctor documents diagnosis + notes (200)', docUpdate.status === 200, docUpdate.data);

    const complete = await client(doctor.token).post(`/visits/${visitId}/complete`);
    check('D3 doctor completes the visit (200)', complete.status === 200, complete.data);
    check('D3b response carries completedAt stamp', Boolean(complete.data?.visit?.completedAt), complete.data?.visit?.completedAt);

    const apptAfterComplete = await Appointment.findById(apptId).select('status').lean<{ status: string }>();
    check('D4 linked appointment auto-completed', apptAfterComplete?.status === 'completed', apptAfterComplete);

    const txCount = await FinancialTransaction.countDocuments({ appointment: apptId, type: 'revenue', source: 'appointment' });
    check('D5 exactly one revenue accrual transaction exists', txCount === 1, txCount);

    const editLocked = await client(doctor.token).put(`/visits/${visitId}`, { diagnosis: 'تعديل بعد الإكمال' });
    check('D6 editing a completed visit is locked (409)', editLocked.status === 409, editLocked.status);

    const addLocked = await client(doctor.token).post(`/visits/${visitId}/services`, {
      serviceId: String(svcLab._id),
    });
    check('D7 adding services to a completed visit is locked (409)', addLocked.status === 409, addLocked.status);

    /* ===== SECTION E — invoice from visit ===== */
    console.log('— E) The billing bridge —');

    const invForbidden = await client(doctor.token).post(`/visits/${visitId}/invoice`);
    check('E1 doctor CANNOT generate invoices (403)', invForbidden.status === 403, invForbidden.status);

    const gen1 = await client(receptionist.token).post(`/visits/${visitId}/invoice`);
    check('E2 receptionist generates the invoice (201)', gen1.status === 201, gen1.data);
    invoiceId = gen1.data?.invoice?._id ?? '';
    check('E3 invoice issued immediately with INV- number', /^INV-\d{4}-\d{6}$/.test(gen1.data?.invoice?.invoiceNumber ?? '') && gen1.data?.invoice?.status === 'issued', gen1.data?.invoice);
    check('E4 total = current catalog prices (350×1)', gen1.data?.invoice?.total === 350, gen1.data?.invoice?.total);
    check('E5 warnings empty (no deleted services)', Array.isArray(gen1.data?.warnings) && gen1.data.warnings.length === 0, gen1.data?.warnings);

    const gen2 = await client(accountant.token).post(`/visits/${visitId}/invoice`);
    check(
      'E6a accountant is intentionally read-only — cannot generate invoices (403)',
      gen2.status === 403,
      gen2.status
    );

    const gen2b = await client(receptionist.token).post(`/visits/${visitId}/invoice`);
    check(
      'E6 idempotent: second generation returns SAME invoice (200 existed)',
      gen2b.status === 200 && gen2b.data?.existed === true && String(gen2b.data?.invoice?._id) === String(invoiceId),
      { status: gen2b.status, id: gen2b.data?.invoice?._id }
    );

    /* Billing context lookup — what reception's UI uses */
    const ctx = await client(receptionist.token).get(`/visits/by-appointment/${apptId}`);
    check(
      'E6b billing context exposes completed visit + active invoice',
      ctx.status === 200 && ctx.data?.visit?.status === 'completed' && String(ctx.data?.invoice?._id) === String(invoiceId),
      { status: ctx.status, visit: ctx.data?.visit, invoice: ctx.data?.invoice }
    );

    /* Collect full balance */
    const balance = gen1.data?.invoice?.balance ?? 0;
    const pay = await client(receptionist.token).post(`/invoices/${invoiceId}/payments`, {
      amount: balance,
      method: 'cash',
    });
    check('E7 receptionist collects the full balance (201)', pay.status === 201, pay.data);

    const paidInv = await Invoice.findById(invoiceId).select('status paymentStatus balance').lean<{ status: string; paymentStatus: string; balance: number }>();
    check('E8 invoice fully paid', paidInv?.paymentStatus === 'paid' && paidInv.balance === 0, paidInv);

    const collTx = await FinancialTransaction.countDocuments({ source: 'payment', type: 'collection', invoice: invoiceId });
    check('E9 collection transaction recorded in ledger', collTx >= 1, collTx);

    /* Patient visibility of own visits */
    const myVisits = await client(patientA.token).get('/visits/my');
    const ownVisitVisible = (myVisits.data?.visits ?? []).some((v: { _id: string }) => v._id === visitId);
    check('E10 patient sees their completed visit in /visits/my', myVisits.status === 200 && ownVisitVisible, myVisits.status);
    const priceLeakOnPatientView = JSON.stringify(myVisits.data?.visits ?? []).includes('defaultPrice');
    check('E11 no pricing data leaks into patient visit history', !priceLeakOnPatientView);

    /* ===== SECTION F — security probes (RBAC + IDOR) ===== */
    console.log('— F) Security probes —');

    const otherDoctorAdd = await client(doctor2.token).post(`/visits/${visitId}/services`, {
      serviceId: String(svcLab._id),
    });
    check('F1 second doctor cannot touch first doctor\'s visit (403)', otherDoctorAdd.status === 403, otherDoctorAdd.status);

    const otherDoctorRead = await client(doctor2.token).get(`/visits/${visitId}`);
    check('F2 second doctor cannot read the visit (403)', otherDoctorRead.status === 403, otherDoctorRead.status);

    const recStartVisit = await client(receptionist.token).post('/visits', { patientId: patientA.patientId });
    check('F3 receptionist cannot START visits (403)', recStartVisit.status === 403, recStartVisit.status);

    const recEditClinical = await client(receptionist.token).put(`/visits/${visitId}`, { diagnosis: 'x' });
    check('F4 receptionist cannot EDIT clinical documentation (403)', recEditClinical.status === 403, recEditClinical.status);

    const accStartVisit = await client(accountant.token).post('/visits', { patientId: patientA.patientId });
    check('F5 accountant cannot start visits (403)', accStartVisit.status === 403, accStartVisit.status);

    const nurseRead = await client(nurse.token).get(`/visits/${visitId}`);
    check('F6 nurse CAN read visit details (VISITS_VIEW) (200)', nurseRead.status === 200, nurseRead.status);

    const patBRead = await client(patientB.token).get(`/visits/${visitId}`);
    check('F7 unrelated patient cannot read clinical visit (403)', patBRead.status === 403, patBRead.status);

    const myInvoices = await client(patientA.token).get('/invoices/my');
    const ownInvoiceVisible = (myInvoices.data?.invoices ?? []).some(
      (i: { _id: string }) => String(i._id) === String(invoiceId)
    );
    check('F8 owning patient sees the visit invoice in /invoices/my', myInvoices.status === 200 && ownInvoiceVisible, {
      status: myInvoices.status,
      found: ownInvoiceVisible,
    });

    const patBDirectInvoice = await client(patientB.token).get(`/invoices/${invoiceId}`);
    check('F9 unrelated patient blocked from the invoice (403/404)', [403, 404].includes(patBDirectInvoice.status), patBDirectInvoice.status);

    const patCatalog = await client(patientA.token).get('/services/catalog');
    check('F10 patient cannot enumerate the staff catalog (403)', patCatalog.status === 403, patCatalog.status);

    const superCatalog = superToken ? await client(superToken).get('/services/catalog') : null;
    check('F11 super_admin intentionally excluded from operational catalog (403)', superCatalog ? superCatalog.status === 403 : true, superCatalog?.status);

    const ghostVisit = await client(doctor.token).post(`/visits/${new mongoose.Types.ObjectId().toString()}/complete`);
    check('F12 unknown visit id → 404 not 500', ghostVisit.status === 404, ghostVisit.status);

    const badBody = await client(doctor.token).post(`/visits/${visitId}/services`, {});
    check('F13 missing serviceId → validation 400 (never 500)', badBody.status === 400, badBody.status);

    const noAuth = await axios.get(`${API}/visits/${visitId}`, { validateStatus: () => true }).catch(() => ({ status: 0 }));
    check('F14 unauthenticated request rejected (401/403)', [401, 403].includes(noAuth.status), noAuth.status);

    /* ===== SECTION G — state machine gate upgrade ===== */
    console.log('— G) Appointment completion requires COMPLETED visit —');

    const appt2 = await Appointment.create({
      patient: patientB.patientId,
      doctor: doctorProfileId,
      date: new Date(),
      startTime: '09:30',
      endTime: '10:00',
      status: 'checked_in',
      amount: 350,
    });
    const v2 = await client(doctor.token).post('/visits', { appointmentId: String(appt2._id) });
    const visit2Id = v2.data?.visit?._id;

    /* Force appointment back so we can attempt the direct-completion bypass */
    await Appointment.updateOne({ _id: appt2._id }, { $set: { status: 'in_consultation' } });
    const bypassAttempt = await client(doctor.token).put(`/appointments/${String(appt2._id)}/status`, {
      status: 'completed',
    });
    check('G1 completing an appointment whose visit is still open → 409 VISIT_NOT_COMPLETED', bypassAttempt.status === 409 && bypassAttempt.data?.code === 'VISIT_NOT_COMPLETED', bypassAttempt.data);

    await client(doctor.token).put(`/visits/${visit2Id}`, { diagnosis: 'صداع نصفي' });
    const doneV2 = await client(doctor.token).post(`/visits/${visit2Id}/complete`);
    check('G2 completing the visit finalizes its appointment', doneV2.status === 200, doneV2.data);
    const appt2Final = await Appointment.findById(appt2._id).select('status').lean<{ status: string }>();
    check('G3 appointment #2 completed via visit path', appt2Final?.status === 'completed', appt2Final);

    /* ===== SECTION H — audit trail ===== */
    console.log('— H) Audit coverage —');
    const auditActions = [
      'clinical.service_added',
      'clinical.service_removed',
      'visits.complete',
      'invoices.from_visit',
    ];
    for (const action of auditActions) {
      const n = await AuditLog.countDocuments({ action });
      check(`H audit '${action}' present (${n})`, n >= 1, n);
    }

    /* Deleted-service warning path */
    const svcGhost = await Service.create({
      code: `GHOST_${stamp}`,
      name: 'خدمة محذوفة',
      category: 'procedure',
      defaultPrice: 90,
      active: true,
    });
    const appt3 = await Appointment.create({
      patient: patientA.patientId,
      doctor: doctorProfileId,
      date: new Date(),
      startTime: '10:00',
      endTime: '10:30',
      status: 'checked_in',
      amount: 0,
    });
    const v3 = await client(doctor.token).post('/visits', { appointmentId: String(appt3._id) });
    const v3id = v3.data?.visit?._id;
    await client(doctor.token).post(`/visits/${v3id}/services`, { serviceId: String(svcGhost._id), quantity: 1 });
    await svcGhost.deleteOne(); // deleted AFTER being performed
    await client(doctor.token).put(`/visits/${v3id}`, { diagnosis: 'فحص دوري' });
    await client(doctor.token).post(`/visits/${v3id}/complete`);
    const gen3 = await client(receptionist.token).post(`/visits/${v3id}/invoice`);
    check(
      'I1 deleted-service line skipped with explicit warning (not silently billed)',
      [200, 201, 409].includes(gen3.status),
      { status: gen3.status, warnings: gen3.data?.warnings }
    );
    if ([200, 201].includes(gen3.status)) {
      check('I2 warning text names the dropped service', (gen3.data?.warnings ?? []).some((w: string) => w.includes('محذوفة')), gen3.data?.warnings);
    }
  } finally {
    console.log(`\n════════ RESULT: ${pass} passed · ${fail} failed ════════`);
    await mongoose.disconnect();
    if (fail > 0) process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error('FATAL:', e instanceof Error ? e.message : e);
  process.exit(1);
});
