/**
 * E2E PROOF — Medication · Prescription · Pharmacy (Phase 6)
 * ===========================================================
 * Runs against a LIVE server and proves:
 *   • medication catalog CRUD/archive/search (master data, zero money fields)
 *   • draft → issue lifecycle with numbering + immutable issuance gate
 *   • atomic dispensing incl. 10-way concurrency (exactly-one-winner)
 *   • idempotent retries, corrections (cancel dispensing / replace Rx)
 *   • patient privacy sanitization
 *   • 15 RBAC/IDOR/security probes across roles
 *   • audit trail coverage for every domain action
 *
 * Prereqs: server running on :5000, migrated+seeded local DB.
 */
import axios, { AxiosInstance } from 'axios';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const API = process.env.E2E_API_URL || 'http://localhost:5000/api';
const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';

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

function draftRxPrecheck(visitRes: { status: number }): boolean {
  return visitRes.status === 201;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  PHARMACY E2E — CATALOG · RX LIFECYCLE · DISPENSING');
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Doctor } = await import('../models/Doctor');
  const { default: Patient } = await import('../models/Patient');
  const { default: Medication } = await import('../models/Medication');
  const { default: Prescription } = await import('../models/Prescription');
  const { default: Dispensing } = await import('../models/Dispensing');
  const { default: Visit } = await import('../models/Visit');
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
  const provisionRole = async (
    role: string,
    nameAr: string
  ): Promise<{ token: string; userId: string }> => {
    const email = `pharm-${role}-${stamp}-${Math.random().toString(36).slice(2, 8)}@test.local`;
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
    const email = `pharm-pat-${stamp}-${Math.random().toString(36).slice(2)}@test.local`;
    const u = await User.create({ name: nameAr, email, password: '123456', role: 'patient' });
    const p = await Patient.create({ user: u._id, gender: 'ذكر' });
    return { token: await loginAs(email), patientId: String(p._id) };
  };

  const doctor = await provisionRole('doctor', 'د. صيدلة تجربة');
  const doctor2 = await provisionRole('doctor', 'د. طبيب آخر صيدلة');
  const pharmacist = await provisionRole('pharmacist', 'صيدلي تجربة');
  const admin = await provisionRole('hospital_admin', 'مدير صيدلة تجربة');
  const receptionist = await provisionRole('receptionist', 'موظف استقبال صيدلة');
  const nurse = await provisionRole('nurse', 'ممرض صيدلة');
  const accountant = await provisionRole('accountant', 'محاسب صيدلة');
  const patientA = await provisionPatient('مريض صيدلة أ');
  const patientB = await provisionPatient('مريض صيدلة ب');

  const dDoc = await Doctor.findOne({ user: doctor.userId }).select('_id').lean<{ _id: mongoose.Types.ObjectId }>();
  const doctorProfileId = String(dDoc!._id);

  /* Establish the doctor→patient care relationship via a historical
     appointment (mirrors real referral/previous-visit usage) */
  const { default: Appointment } = await import('../models/Appointment');
  const carePatients = [patientA.patientId, patientB.patientId];
  for (let i = 0; i < carePatients.length; i++) {
    await Appointment.create({
      doctor: doctorProfileId,
      patient: carePatients[i],
      date: new Date(Date.now() - 7 * 24 * 3600 * 1000),
      startTime: i === 0 ? '08:00' : '08:30',
      endTime: i === 0 ? '08:30' : '09:00',
      status: 'completed',
      amount: 0,
      createdBy: admin.userId,
    });
  }

  const dApi = client(doctor.token);
  const d2Api = client(doctor2.token);
  const phApi = client(pharmacist.token);
  const adApi = client(admin.token);
  const recApi = client(receptionist.token);
  const nApi = client(nurse.token);
  const accApi = client(accountant.token);
  const patAApi = client(patientA.token);
  const patBApi = client(patientB.token);
  const anonApi = client();

  /* ================= SECTION A — CATALOG MANAGEMENT ================= */
  console.log('\n── A. Medication catalog ──');

  let paracetamolId = '';
  {
    const res = await adApi.post('/medications', {
      code: `PH-PARA-${stamp}`,
      genericName: `باراسيتامول تجريبي ${stamp}`,
      brandName: `بانادول تجريبي ${stamp}`,
      strength: '500mg',
      dosageForm: 'tablet',
      route: 'oral',
      unit: 'قرص',
      instructions: 'قرص كل 8 ساعات',
    });
    check('admin creates medication (201, code uppercased)', res.status === 201 && res.data.medication.code === `PH-PARA-${stamp}`.toUpperCase(), res.data);
    paracetamolId = res.data?.medication?._id ?? '';
    if (!paracetamolId) throw new Error('catalog fixture failed — aborting');
  }

  {
    const res = await adApi.post('/medications', {
      code: `PH-PARA-DUP-${stamp}`,
      genericName: `باراسيتامول تجريبي ${stamp}`,
      dosageForm: 'syrup',
      route: 'oral',
    });
    check('duplicate ACTIVE generic name rejected (409 MEDICATION_DUPLICATE)', res.status === 409 && res.data?.code === 'MEDICATION_DUPLICATE', res.data);
  }

  let antibioticId = '';
  {
    const res = await adApi.post('/medications', {
      code: `PH-AMOX-${stamp}`,
      genericName: `أموكسيسيلين تجريبي ${stamp}`,
      brandName: `هيباموكس تجريبي ${stamp}`,
      strength: '500mg',
      dosageForm: 'capsule',
      route: 'oral',
    });
    antibioticId = res.data?.medication?._id ?? '';
    const upd = await adApi.put(`/medications/${antibioticId}`, { strength: '1g', instructions: 'كبسولة كل 12 ساعة' });
    check(
      'update stamps updatedBy + persists',
      upd.status === 200 && upd.data?.medication?.strength === '1g' && String(upd.data?.medication?.updatedBy ?? '') === admin.userId,
      upd.data
    );
  }

  {
    const arch = await adApi.patch(`/medications/${antibioticId}/archive`);
    const unarch = await adApi.patch(`/medications/${antibioticId}/archive`);
    check(
      'archive toggles active false→true (soft, never delete)',
      arch.status === 200 && arch.data?.medication?.active === false && unarch.data?.medication?.active === true,
      { arch: arch.status, activeAfterArch: arch.data?.medication?.active }
    );
  }

  {
    const res = await phApi.post('/medications', {
      code: `PH-HACK-${stamp}`,
      genericName: 'اختراق صيدلي',
      dosageForm: 'tablet',
      route: 'oral',
    });
    check('pharmacist CANNOT create medications (403)', res.status === 403, res.status);
  }

  {
    const res = await dApi.get(`/medications?q=${encodeURIComponent(`بارا`)}`);
    const meds = res.data?.medications ?? [];
    const found = meds.some((m: any) => String(m._id) === paracetamolId);
    const moneyKeys = JSON.stringify(meds).match(/defaultPrice|"price"|cost|profit/gi);
    check('doctor searches catalog by prefix — ZERO money fields in DTOs', res.status === 200 && found && !moneyKeys, { found, moneyKeys });
  }

  {
    const res = await dApi.get('/medications?limit=5000');
    check('catalog pagination clamped to MAX_LIMIT=100', res.data?.pagination?.limit === 100, res.data?.pagination);
  }

  {
    const res = await adApi.get('/medications?active=false');
    const allInactive = (res.data?.medications ?? []).every((m: any) => m.active === false);
    check('list filters archived entries via active=false', res.status === 200 && allInactive, res.status);
  }

  /* ================= SECTION B — DRAFT LIFECYCLE ================= */
  console.log('\n── B. Draft → Issue lifecycle ──');

  const visitRes = await dApi.post('/visits', { patientId: patientA.patientId, chiefComplaint: 'صداع وحرارة' });
  const visitId = visitRes.data?.visit?._id ?? visitRes.data?._id ?? '';
  check('doctor opens a visit for the encounter', visitRes.status === 201 && Boolean(visitId), visitRes.data);
  if (!visitId || !draftRxPrecheck(visitRes)) {
    console.log('\n💥 cannot continue without a visit — aborting');
    process.exit(1);
  }

  let draftRxId = '';
  {
    const res = await dApi.post(`/visits/${visitId}/prescriptions`, {
      items: [
        { medicationId: paracetamolId, quantity: 5 },
        { medication: 'شاي بالزنجبيل (نص حر)', quantity: 1 },
      ],
      notes: 'راحة تامة',
    });
    const rx = res.data?.prescription;
    check(
      'draft created via visit scope (status=draft, server snapshot, free-text preserved)',
      res.status === 201 && rx?.status === 'draft' && rx?.items?.[0]?.snapshot?.code === `PH-PARA-${stamp}`.toUpperCase() && rx?.items?.[0]?.medication?.includes('باراسيتامول') && rx?.items?.[1]?.medication === 'شاي بالزنجبيل (نص حر)',
      res.data
    );
    draftRxId = rx?._id ?? '';
  }

  {
    const res = await phApi.post(`/visits/${visitId}/prescriptions`, {
      items: [{ medicationId: paracetamolId }],
    });
    check('pharmacist CANNOT create prescriptions (403)', res.status === 403, res.status);
  }

  {
    const res = await d2Api.put(`/prescriptions/${draftRxId}/draft`, {
      items: [{ medication: 'سرقة وصفة', dosage: 'x', frequency: 'y' }],
    });
    check('foreign doctor CANNOT edit the draft (403)', res.status === 403, res.status);
  }

  {
    const res = await dApi.put(`/prescriptions/${draftRxId}/draft`, {
      items: [
        { medicationId: paracetamolId, dosage: 'قرص', frequency: 'كل 8 ساعات', duration: '5 أيام', quantity: 5 },
      ],
      notes: 'محدثة',
    });
    check(
      'prescriber edits draft: items normalized, quantity enforced',
      res.status === 200 && res.data?.prescription?.items?.length === 1 && res.data?.prescription?.items?.[0]?.quantity === 5,
      res.data
    );
  }

  /* Temporarily break completeness to prove the issue gate, then repair */
  {
    await dApi.put(`/prescriptions/${draftRxId}/draft`, {
      items: [{ medicationId: paracetamolId, dosage: 'قرص', quantity: 5 }],
    });
    const bad = await dApi.post(`/prescriptions/${draftRxId}/issue`);
    check('issue blocked without frequency (422 INCOMPLETE_ITEM_FOR_ISSUE)', bad.status === 422 && bad.data?.code === 'INCOMPLETE_ITEM_FOR_ISSUE', bad.data);

    await dApi.put(`/prescriptions/${draftRxId}/draft`, {
      items: [{ medicationId: paracetamolId, dosage: 'قرص', frequency: 'كل 8 ساعات', duration: '5 أيام', quantity: 5 }],
    });
    const good = await dApi.post(`/prescriptions/${draftRxId}/issue`);
    const rx = good.data?.prescription;
    check(
      'issue assigns RX-YYYY-NNNNNN and arms counters',
      good.status === 200 && /^RX-\d{4}-\d{6}$/.test(rx?.prescriptionNumber ?? '') && rx?.status === 'issued' && rx?.items?.[0]?.remainingQuantity === 5,
      good.data
    );

    const again = await dApi.post(`/prescriptions/${draftRxId}/issue`);
    check('double-issue blocked (409)', again.status === 409, again.data);

    const edit = await dApi.put(`/prescriptions/${draftRxId}/draft`, { items: [{ medication: 'تلاعب' }] });
    check('issued content immutable (409 PRESCRIPTION_NOT_EDITABLE)', edit.status === 409 && edit.data?.code === 'PRESCRIPTION_NOT_EDITABLE', edit.data);
  }

  /* ================= SECTION C — QUEUE & ATOMIC DISPENSING ================= */
  console.log('\n── C. Pharmacy queue & atomic dispensing ──');

  {
    const res = await phApi.get('/pharmacy/queue');
    const listed = (res.data?.prescriptions ?? []).some((p: any) => String(p._id) === draftRxId);
    const ours = (res.data?.prescriptions ?? []).find((p: any) => String(p._id) === draftRxId);
    check(
      'queue lists actionable prescriptions with batched totals (no N+1)',
      res.status === 200 && listed && ours?.prescribedTotal === 5 && ours?.dispensedTotal === 0,
      { status: res.status, ours }
    );
  }

  {
    const forbidden = await Promise.all([
      dApi.get('/pharmacy/queue'),
      recApi.get('/pharmacy/queue'),
      accApi.get('/pharmacy/queue'),
    ]);
    check('queue forbidden for doctor/receptionist/accountant (403×3)', forbidden.every((r) => r.status === 403), forbidden.map((r) => r.status));
  }

  const firstItemId = (await Prescription.findById(draftRxId))!.items[0]._id.toString();
  {
    const res = await phApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, {
      lines: [{ itemId: firstItemId, quantity: 2 }],
    });
    const fresh = await Prescription.findById(draftRxId);
    check(
      'partial fill → partially_dispensed, remainingAfter accurate',
      res.status === 201 && fresh!.status === 'partially_dispensed' && fresh!.items[0].remainingQuantity === 3 && res.data?.dispensing?.items?.[0]?.remainingAfter === 3,
      { status: res.status, st: fresh?.status, rem: fresh?.items[0]?.remainingQuantity }
    );
  }

  {
    const res = await phApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, {
      lines: [{ itemId: firstItemId, quantity: 4 }],
    });
    const fresh = await Prescription.findById(draftRxId);
    check(
      'over-remaining rejected pre-write (409 DISPENSE_QUANTITY_EXCEEDED, state intact)',
      res.status === 409 && res.data?.code === 'DISPENSE_QUANTITY_EXCEEDED' && fresh!.items[0].remainingQuantity === 3,
      { status: res.status, rem: fresh?.items[0]?.remainingQuantity }
    );
  }

  {
    const res = await phApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, {
      lines: [{ itemId: firstItemId, quantity: 3 }],
    });
    const fresh = await Prescription.findById(draftRxId);
    check('completing the remainder flips to dispensed', res.status === 201 && fresh!.status === 'dispensed', { st: fresh?.status });

    const again = await phApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, {
      lines: [{ itemId: firstItemId, quantity: 1 }],
    });
    check('re-dispensing a fully dispensed rx blocked (409)', again.status === 409 && again.data?.code === 'PRESCRIPTION_NOT_ACTIONABLE', again.data);
  }

  {
    const key = `e2e-idem-${stamp}`;
    const r1 = await phApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, { lines: [], idempotencyKey: key });
    void r1;
    /* Retry semantics proven below on a live rx; here verify history listing */
    const hist = await phApi.get(`/pharmacy/dispensing?prescriptionId=${draftRxId}`);
    check(
      'dispensing history filtered by prescription (2 records)',
      hist.status === 200 && (hist.data?.dispensings ?? []).length === 2,
      hist.data?.dispensings?.length
    );
  }

  /* ---------- 10-WAY CONCURRENCY ---------- */
  console.log('\n── C2. Concurrency: 10 racing requests vs remaining=10 ──');
  {
    const concRes = await dApi.post('/visits', { patientId: patientA.patientId, chiefComplaint: 'اختبار تزامن' });
    const concVisit = concRes.data?.visit?._id ?? concRes.data?._id;
    const rxRes = await dApi.post(`/visits/${concVisit}/prescriptions`, {
      items: [{ medicationId: antibioticId, dosage: 'كبسولة', frequency: 'كل 12 ساعة', duration: '5 أيام', quantity: 10 }],
    });
    const concRxId = rxRes.data.prescription._id;
    await dApi.post(`/prescriptions/${concRxId}/issue`);
    const concItemId = (await Prescription.findById(concRxId))!.items[0]._id.toString();

    const attempts = Array.from({ length: 10 }, (_, i) =>
      phApi
        .post(`/pharmacy/prescriptions/${concRxId}/dispense`, {
          lines: [{ itemId: concItemId, quantity: 10 }],
          idempotencyKey: `conc-${concRxId}-${i}`,
        })
        .then((r) => ({ ok: r.status === 201 || r.status === 200, code: r.data?.code }))
    );
    const results = await Promise.all(attempts);
    const winners = results.filter((r) => r.ok);
    const losers = results.filter((r) => !r.ok);

    const totalCompleted = await Dispensing.countDocuments({ prescriptionId: concRxId, status: 'completed' });
    const fresh = await Prescription.findById(concRxId);
    check('exactly ONE winner out of 10 concurrent requests', winners.length === 1, winners.length);
    check(
      'nine losers carry stable conflict codes',
      losers.length === 9 && losers.every((l) => ['DISPENSE_QUANTITY_EXCEEDED', 'DISPENSING_CONFLICT', 'PRESCRIPTION_NOT_ACTIONABLE'].includes(String(l.code))),
      losers.map((l) => l.code)
    );
    check('DB ends consistent: remaining=0, single completed record', fresh!.items[0].remainingQuantity === 0 && totalCompleted === 1, {
      rem: fresh!.items[0].remainingQuantity,
      records: totalCompleted,
    });
  }

  /* ---------- Idempotent retry on a live partial ---------- */
  {
    const retrySetup = await dApi.post('/visits', { patientId: patientB.patientId, chiefComplaint: 'إعادة آمنة' });
    const v = retrySetup.data?.visit?._id ?? retrySetup.data?._id;
    const rxRes = await dApi.post(`/visits/${v}/prescriptions`, {
      items: [{ medicationId: paracetamolId, dosage: 'قرص', frequency: 'كل 8 ساعات', quantity: 6 }],
    });
    const rid = rxRes.data.prescription._id;
    await dApi.post(`/prescriptions/${rid}/issue`);
    const iid = (await Prescription.findById(rid))!.items[0]._id.toString();
    const key = `retry-${rid}`;
    const first = await phApi.post(`/pharmacy/prescriptions/${rid}/dispense`, { lines: [{ itemId: iid, quantity: 2 }], idempotencyKey: key });
    const second = await phApi.post(`/pharmacy/prescriptions/${rid}/dispense`, { lines: [{ itemId: iid, quantity: 2 }], idempotencyKey: key });
    const records = await Dispensing.countDocuments({ prescriptionId: rid });
    check(
      'same idempotencyKey retries return the SAME record (no duplication)',
      first.status === 201 && second.status === 200 && second.data?.duplicate === true && String(second.data?.dispensing?._id) === String(first.data?.dispensing?._id) && records === 1,
      { f: first.status, s: second.status, n: second.data?.duplicate, records }
    );

    /* Corrections: cancel that dispensing → quantities restored */
    const cancel = await phApi.post(`/pharmacy/dispensing/${first.data.dispensing._id}/cancel`, { reason: 'خطأ صرف تجريبي' });
    const restored = await Prescription.findById(rid);
    check(
      'cancelling dispensing restores quantities atomically (partially→issued)',
      cancel.status === 200 && restored!.items[0].remainingQuantity === 6 && restored!.status === 'issued',
      { status: cancel.status, rem: restored?.items[0]?.remainingQuantity, st: restored?.status }
    );

    const dbl = await phApi.post(`/pharmacy/dispensing/${first.data.dispensing._id}/cancel`, {});
    check('double-cancel of dispensing blocked (409)', dbl.status === 409 && dbl.data?.code === 'DISPENSING_ALREADY_CANCELLED', dbl.data);
  }

  /* ================= SECTION D — REPLACE & CANCEL ================= */
  console.log('\n── D. Replace & withdraw ──');

  let replacedOriginalId = '';
  {
    const setup = await dApi.post('/visits', { patientId: patientA.patientId, chiefComplaint: 'استبدال' });
    const v = setup.data?.visit?._id ?? setup.data?._id;
    const rxRes = await dApi.post(`/visits/${v}/prescriptions`, {
      items: [{ medicationId: antibioticId, dosage: 'كبسولة', frequency: 'كل 12 ساعة', quantity: 10 }],
    });
    replacedOriginalId = rxRes.data.prescription._id;
    await dApi.post(`/prescriptions/${replacedOriginalId}/issue`);

    const noReason = await dApi.post(`/prescriptions/${replacedOriginalId}/replace`, {
      items: [{ medicationId: antibioticId, dosage: 'كبسولة', frequency: 'كل 12 ساعة', quantity: 10 }],
    });
    check(
      'replacement without reason rejected (400)',
      noReason.status === 400 && (noReason.data?.code === 'REPLACEMENT_REASON_REQUIRED' || Array.isArray(noReason.data?.errors)),
      { status: noReason.status, code: noReason.data?.code }
    );

    const rep = await dApi.post(`/prescriptions/${replacedOriginalId}/replace`, {
      items: [{ medicationId: antibioticId, dosage: 'كبسولة', frequency: 'كل 8 ساعات', duration: '7 أيام', quantity: 14 }],
      replacementReason: 'تعديل الجرعة بعد مراجعة التحاليل',
    });
    const original = await Prescription.findById(replacedOriginalId);
    check(
      'replace withdraws original + issues corrected copy (linked chain)',
      rep.status === 201 && rep.data?.prescription?.status === 'issued' && /^RX-\d{4}-\d{6}$/.test(rep.data?.prescription?.prescriptionNumber ?? '') && original!.status === 'cancelled' && String(rep.data?.prescription?.replacedPrescriptionId ?? '') === replacedOriginalId,
      { status: rep.status, origSt: original?.status }
    );
  }

  {
    const cPh = await phApi.post(`/prescriptions/${replacedOriginalId}/cancel`, { reason: 'x' });
    check('pharmacist CANNOT cancel prescriptions (403)', cPh.status === 403, cPh.status);

    const cAdmin = await adApi.post(`/prescriptions/${replacedOriginalId}/cancel`, { reason: 'سحب من الإدارة' });
    check('hospital admin cancels withdrawn rx → already terminal (409)', cAdmin.status === 409, cAdmin.data);
  }

  {
    const setup = await dApi.post('/visits', { patientId: patientB.patientId, chiefComplaint: 'إلغاء جزئي' });
    const v = setup.data?.visit?._id ?? setup.data?._id;
    const rxRes = await dApi.post(`/visits/${v}/prescriptions`, {
      items: [{ medicationId: paracetamolId, dosage: 'قرص', frequency: 'كل 8 ساعات', quantity: 4 }],
    });
    const cid = rxRes.data.prescription._id;
    await dApi.post(`/prescriptions/${cid}/issue`);
    const iid = (await Prescription.findById(cid))!.items[0]._id.toString();
    await phApi.post(`/pharmacy/prescriptions/${cid}/dispense`, { lines: [{ itemId: iid, quantity: 1 }] });

    const cForeign = await d2Api.post(`/prescriptions/${cid}/cancel`, { reason: 'x' });
    check('foreign doctor CANNOT cancel (403)', cForeign.status === 403, cForeign.status);

    const cOk = await dApi.post(`/prescriptions/${cid}/cancel`, { reason: 'تحسنت الحالة' });
    check('prescriber cancels partially-dispensed rx (mirror isCancelled set)', cOk.status === 200 && cOk.data?.prescription?.status === 'cancelled' && cOk.data?.prescription?.isCancelled === true, cOk.data);

    const after = await phApi.post(`/pharmacy/prescriptions/${cid}/dispense`, { lines: [{ itemId: iid, quantity: 1 }] });
    check('dispensing against cancelled rx blocked (409)', after.status === 409 && after.data?.code === 'PRESCRIPTION_NOT_ACTIONABLE', after.data);
  }

  /* ---------- Legacy one-shot compatibility ---------- */
  {
    const res = await dApi.post('/prescriptions', {
      visitId,
      items: [{ medicationId: paracetamolId, dosage: 'قرص', frequency: 'كل 12 ساعة', quantity: 2 }],
    });
    check(
      'legacy POST /prescriptions still creates+issues in one shot',
      res.status === 201 && res.data?.prescription?.status === 'issued' && Boolean(res.data?.prescription?.prescriptionNumber),
      res.data
    );
    void visitId;
  }

  /* ================= PATIENT PRIVACY ================= */
  console.log('\n── E. Patient privacy ──');
  {
    const mine = await patAApi.get('/prescriptions/my');
    const docs = mine.data?.prescriptions ?? [];
    const raw = JSON.stringify(docs);
    const leaked = raw.match(/remainingQuantity|dispensedQuantity|notifiedVia|createdBy|cancelledBy/g);
    check(
      'patient list: sanitized payloads + pagination meta (no internal counters)',
      mine.status === 200 && docs.length >= 2 && !leaked && Boolean(mine.data?.pagination),
      { n: docs.length, leaked }
    );
    const sample = docs.find((d: any) => Array.isArray(d.items) && d.items.length > 0);
    check('patient items expose status + fullyDispensed flag only', sample && 'fullyDispensed' in sample.items[0] && !('remainingQuantity' in sample.items[0]), sample?.items?.[0]);
  }

  {
    const targetId = replacedOriginalId;
    const foreign = await patBApi.get(`/prescriptions/${targetId}`);
    check('patient B CANNOT read patient A prescription (403)', foreign.status === 403, foreign.status);
    const own = await patAApi.get(`/prescriptions/${targetId}`);
    const ownRaw = JSON.stringify(own.data?.prescription ?? {});
    check(
      'patient A reads OWN prescription sanitized (403-proof ownership path)',
      own.status === 200 && !ownRaw.match(/remainingQuantity|createdBy/g),
      own.status
    );
  }

  /* ================= SECURITY PROBES (≥12) ================= */
  console.log('\n── F. Security probes ──');

  async function expectStatus(name: string, p: Promise<{ status: number; data: any }>, want: number[], code?: string) {
    const r = await p;
    check(`${name} → ${want.join('/')}`, want.includes(r.status) && (!code || r.data?.code === code), { got: r.status, code: r.data?.code });
  }

  const junkItem = (await Medication.findOne().lean())!;
  void junkItem;

  await expectStatus('F1 pharmacist creates prescription', phApi.post('/prescriptions', { patientId: patientA.patientId, items: [{ medication: 'x', dosage: 'y', frequency: 'z' }] }), [403]);
  await expectStatus('F2 pharmacist edits draft', phApi.put(`/prescriptions/${draftRxId}/draft`, { items: [{ medication: 'x' }] }), [403]);
  await expectStatus('F3 pharmacist issues prescription', phApi.post(`/prescriptions/${draftRxId}/issue`), [403]);
  await expectStatus('F4 pharmacist cancels prescription', phApi.post(`/prescriptions/${draftRxId}/cancel`, {}), [403]);
  await expectStatus('F5 pharmacist updates medication', phApi.put(`/medications/${paracetamolId}`, { strength: 'hack' }), [403]);
  await expectStatus('F6 pharmacist archives medication', phApi.patch(`/medications/${paracetamolId}/archive`), [403]);
  await expectStatus('F7 doctor opens pharmacy queue', dApi.get('/pharmacy/queue'), [403]);
  await expectStatus('F8 doctor dispenses', dApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, { lines: [{ itemId: firstItemId, quantity: 1 }] }), [403]);
  await expectStatus('F9 nurse dispenses', nApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, { lines: [{ itemId: firstItemId, quantity: 1 }] }), [403]);
  await expectStatus('F10 patient dispenses', patAApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, { lines: [{ itemId: firstItemId, quantity: 1 }] }), [403]);
  await expectStatus('F11 doctor2 reads foreign prescription', d2Api.get(`/prescriptions/${replacedOriginalId}`), [403]);
  await expectStatus('F12 anonymous hits queue', anonApi.get('/pharmacy/queue'), [401]);
  await expectStatus('F13 malformed ObjectId handled (400 CastError)', dApi.get('/prescriptions/not-an-object-id'), [400, 404]);
  await expectStatus('F14 invalid dispense payload (itemId shape)', phApi.post(`/pharmacy/prescriptions/${draftRxId}/dispense`, { lines: [{ itemId: 'garbage', quantity: -5 }] }), [400]);
  await expectStatus('F15 accountant archives medication', accApi.patch(`/medications/${paracetamolId}/archive`), [403]);

  /* ================= AUDIT TRAIL ================= */
  console.log('\n── G. Audit coverage ──');
  {
    const actions = ['medication.created', 'medication.updated', 'medication.archived', 'medication.unarchived', 'prescription.created', 'prescription.updated', 'prescription.issued', 'prescription.cancelled', 'prescription.replaced', 'dispensing.created', 'dispensing.cancelled'];
    const rows = await AuditLog.find({ action: { $in: actions }, createdAt: { $gte: new Date(stamp) } }).lean();
    const seen = new Set(rows.map((r: any) => r.action));
    const missing = actions.filter((a) => !seen.has(a));
    check('every domain action audited this run', missing.length === 0, missing);
    check('audit metadata carries references (resource ids present)', rows.every((r: any) => r.resource && r.resourceId), undefined);
  }

  /* ================= SUMMARY ================= */
  console.log('\n════════════════════════════════════════');
  console.log(`  PHARMACY E2E RESULT: ${pass} passed, ${fail} failed`);
  console.log('════════════════════════════════════════\n');

  await mongoose.disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('💥 crashed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
