/**
 * END-TO-END WORKFLOW TEST (§29 of the Domain Audit)
 * --------------------------------------------------
 * Exercises the full hospital ERP chain through the real HTTP API:
 *
 *   admin login → create doctor → publish weekly schedule →
 *   register walk-in patient (MRN) → reception booking →
 *   confirm → check-in → doctor login → clinical visit (SOAP) →
 *   prescription → complete visit → verify revenue transaction →
 *   record payment → verify finance report
 *
 * Negative paths are asserted too: completing without a documented
 * visit must fail (409), double payment must fail (409), and doctors
 * must never receive financial fields from /appointments/all.
 *
 * PREREQUISITES
 *   1. MongoDB reachable via MONGO_URI (.env)
 *   2. API server running (npm run dev) on E2E_BASE_URL (default http://localhost:5000)
 *
 * RUN
 *   npx ts-node src/scripts/e2e-workflow.ts
 *
 * The script creates tagged records (e2e-*@test.local) and never mutates
 * or deletes existing medical data.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import axios from 'axios';

dotenv.config();

import User from '../models/User';
import Branch from '../models/Branch';
import Department from '../models/Department';
import Specialty from '../models/Specialty';
import Appointment from '../models/Appointment';
import FinancialTransaction from '../models/FinancialTransaction';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5000';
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
    console.error(`  ❌ ${name}`, detail !== undefined ? JSON.stringify(detail).slice(0, 300) : '');
  }
}

async function main() {
  const uri = process.env.E2E_MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
  console.log(`\n🔗 Connected to DB. Target API: ${BASE_URL}\n`);

  /* ================= ARRANGE (master data + accounts) ================= */

  let branch = await Branch.findOne({ isActive: true });
  if (!branch) branch = await Branch.create({ name: 'الفرع الرئيسي (e2e)', city: 'القاهرة', isMain: true });

  let department = await Department.findOne({ isActive: true });
  if (!department) department = await Department.create({ name: 'قسم الباطنة (e2e)', branch: branch._id });

  let specialty = await Specialty.findOne({ isActive: true });
  if (!specialty) specialty = await Specialty.create({ name: 'باطنة (e2e)', department: department._id });

  const adminEmail = `e2e-admin-${TAG}@test.local`;
  const adminPassword = 'Passw0rd!123';
  await User.create({
    name: 'E2E Admin',
    email: adminEmail,
    password: adminPassword,
    role: 'hospital_admin',
    phone: `010000${String(TAG).slice(-6)}`,
    isVerified: true,
    isActive: true,
  });

  /* ================= ACT (HTTP only) ================= */

  const api: any = axios.create({ baseURL: BASE_URL, validateStatus: () => true });

  console.log('▶ STEP 1 — admin login');
  const loginRes = await api.post('/api/auth/login', { email: adminEmail, password: adminPassword });
  check('admin can log in', loginRes.status === 200 && !!loginRes.data?.token, loginRes.data);
  const adminAuth = { Authorization: `Bearer ${loginRes.data?.token}` };

  console.log('▶ STEP 2 — create doctor');
  const doctorEmail = `e2e-doctor-${TAG}@test.local`;
  const doctorPassword = 'DocPass!12345';
  const docRes = await api.post(
    '/api/doctors-admin',
    {
      name: 'د. أحمد التجربة',
      email: doctorEmail,
      password: doctorPassword,
      specialtyRef: String(specialty._id),
      department: String(department._id),
      branch: String(branch._id),
      consultationFee: 350,
      slotDuration: 30,
    },
    { headers: adminAuth }
  );
  check('doctor created & auto-approved', docRes.status === 201 && !!docRes.data?.doctor?._id, docRes.data);
  const doctorId: string | undefined = docRes.data?.doctor?._id;

  console.log('▶ STEP 3 — publish weekly schedule');
  const DAY_NAMES = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
  const days = DAY_NAMES.map((day) => ({
    day,
    isWorking: day === 'sunday' || day === 'monday',
    periods: [{ start: '09:00', end: '14:00' }],
    breaks: [],
  }));
  const schedRes = await api.put(`/api/doctors-admin/${doctorId}/schedule`, { days, slotDuration: 30 }, { headers: adminAuth });
  check('weekly schedule saved', schedRes.status === 200, schedRes.data);

  console.log('▶ STEP 4 — read computed availability');
  const today = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const availRes = await api.get(
    `/api/appointments/range-availability?doctorId=${doctorId}&from=${iso(today)}&days=7`,
    { headers: adminAuth }
  );
  const availDays: any[] = availRes.data?.days || [];
  let slot: { date: string; startTime: string } | null = null;
  for (const d of availDays) {
    for (const s of d.slots || []) {
      if ((s.isAvailable ?? s.available) !== false) {
        slot = { date: d.date, startTime: s.startTime };
        break;
      }
    }
    if (slot) break;
  }
  check('availability engine returns a bookable slot', !!slot, availDays.slice(0, 1));

  console.log('▶ STEP 5 — register walk-in patient at reception');
  const patientPhone = `012345${String(TAG).slice(-5)}`;
  const patRes = await api.post(
    '/api/staff-patients',
    { name: 'مريض التجربة', phone: patientPhone, gender: 'ذكر' },
    { headers: adminAuth }
  );
  check('patient created with MRN', patRes.status === 201 && !!patRes.data?.patient?.mrn, patRes.data);
  const patientId: string | undefined = patRes.data?.patient?._id;

  console.log('▶ STEP 6 — reception booking');
  const bookRes = await api.post(
    '/api/appointments/reception',
    {
      patientId,
      doctorId,
      date: slot!.date,
      startTime: slot!.startTime,
      reason: 'كشف أول',
    },
    { headers: adminAuth }
  );
  check('appointment booked (auto-confirmed by reception)', bookRes.status === 201 && ['confirmed', 'pending'].includes(bookRes.data?.appointment?.status), bookRes.data);
  const appointmentId: string | undefined = bookRes.data?.appointment?._id;
  const apptStatus: string = bookRes.data?.appointment?.status;

  if (apptStatus === 'pending') {
    const confirmRes = await api.put(`/api/appointments/${appointmentId}/status`, { status: 'confirmed' }, { headers: adminAuth });
    check('appointment confirmed', confirmRes.status === 200 && confirmRes.data?.appointment?.status === 'confirmed', confirmRes.data);
  }

  console.log('▶ STEP 7 — negative: complete before documentation must fail');
  const earlyFromConfirmed = await api.put(`/api/appointments/${appointmentId}/status`, { status: 'completed' }, { headers: adminAuth });
  check('state machine blocks confirmed→completed', [400, 409].includes(earlyFromConfirmed.status), earlyFromConfirmed.data);

  console.log('▶ STEP 8 — check-in');
  const checkinRes = await api.put(`/api/appointments/${appointmentId}/status`, { status: 'checked_in' }, { headers: adminAuth });
  check('patient checked in', checkinRes.status === 200 && checkinRes.data?.appointment?.status === 'checked_in', checkinRes.data);

  /* Now the patient is checked_in with NO visit — this isolates the
     clinical-documentation gate. The state machine permits
     checked_in→in_consultation on a bare status change, so a doctor can
     reach consultation without documenting; completion must STILL be
     impossible without a Visit record (409 documentation gate). */
  const docLoginEarly = await api.post('/api/auth/login', { email: doctorEmail, password: doctorPassword });
  const doctorAuthEarly = { Authorization: `Bearer ${docLoginEarly.data?.token}` };
  await api.put(`/api/appointments/${appointmentId}/status`, { status: 'in_consultation' }, { headers: doctorAuthEarly });
  const earlyComplete = await api.put(`/api/appointments/${appointmentId}/status`, { status: 'completed' }, { headers: adminAuth });
  check('completing an undocumented in-consultation appointment is rejected with 409', earlyComplete.status === 409, earlyComplete.data);

  console.log('▶ STEP 9 — doctor logs in and documents the visit');
  const docLogin = await api.post('/api/auth/login', { email: doctorEmail, password: doctorPassword });
  check('doctor can log in', docLogin.status === 200 && !!docLogin.data?.token, docLogin.data);
  const doctorAuth = { Authorization: `Bearer ${docLogin.data?.token}` };

  const visitRes = await api.post(
    '/api/visits',
    {
      appointmentId,
      chiefComplaint: 'صداع مستمر',
      symptoms: ['صداع', 'أرق'],
      diagnosis: 'شد عضلي',
      clinicalNotes: 'ينصح بالراحة والمسكنات',
    },
    { headers: doctorAuth }
  );
  check('clinical visit documented', visitRes.status === 201 && !!visitRes.data?.visit?._id, visitRes.data);

  console.log('▶ STEP 10 — prescription');
  const rxRes = await api.post(
    '/api/prescriptions',
    {
      appointmentId,
      items: [{ medication: 'باراسيتامول', dosage: '500mg', frequency: 'مرتين يومياً', duration: '5 أيام' }],
      notes: 'بعد الأكل',
    },
    { headers: doctorAuth }
  );
  check('prescription issued', rxRes.status === 201 && !!rxRes.data?.prescription?._id, rxRes.data);
  const prescriptionId: string | undefined = rxRes.data?.prescription?._id;

  console.log('▶ STEP 11 — complete via the clinical lifecycle (Phase 5 gate)');
  /* Phase 5: the state machine no longer accepts bare completion —
     the encounter must be COMPLETED by its treating doctor first. */
  const gateAttempt = await api.put(`/api/appointments/${appointmentId}/status`, { status: 'completed' }, { headers: doctorAuth });
  check('bare completion blocked while visit is open (409 VISIT_NOT_COMPLETED)', gateAttempt.status === 409 && gateAttempt.data?.code === 'VISIT_NOT_COMPLETED', gateAttempt.data);

  const visitId = visitRes.data?.visit?._id;
  const completeVisitRes = await api.post(`/api/visits/${visitId}/complete`, {}, { headers: doctorAuth });
  check('doctor completes the visit', completeVisitRes.status === 200 && completeVisitRes.data?.visit?.status === 'completed', completeVisitRes.data);

  const { default: AppointmentModel } = await import('../models/Appointment');
  const apptDoc = await AppointmentModel.findById(appointmentId).select('status').lean<{ status: string }>();
  check('appointment finalized automatically through visit completion', apptDoc?.status === 'completed', apptDoc);

  const tx = await FinancialTransaction.findOne({ appointment: appointmentId });
  check('revenue transaction posted to ledger', !!tx, null);
  check('ledger amount equals consultation fee (350)', Number(tx?.amount) === 350, tx?.amount);

  console.log('▶ STEP 12 — record collection through the canonical invoice flow');
  /* Money moves ONLY through Invoice → Payment → Ledger (POST /invoices/:id/payments).
     Reception creates the checkout invoice explicitly — the old
     appointment-level payment endpoint no longer exists. */
  const catList = await api.get('/api/services?code=CONSULTATION', { headers: adminAuth });
  let svcId = catList.data?.services?.[0]?._id;
  if (!svcId) {
    const serviceCreate = await api.post(
      '/api/services',
      { code: 'CONSULTATION', name: 'كشف عادي', category: 'consultation', defaultPrice: 350 },
      { headers: adminAuth }
    );
    svcId = serviceCreate.data?.service?._id;
  }
  const invCreate = await api.post(
    '/api/invoices',
    {
      patientId,
      appointmentId,
      items: [{ serviceId: svcId, quantity: 1 }],
    },
    { headers: adminAuth }
  );
  check('checkout invoice created for the appointment', invCreate.status === 201, invCreate.data);
  const invoiceId = invCreate.data?.invoice?._id;
  const issued = await api.post(`/api/invoices/${invoiceId}/issue`, {}, { headers: adminAuth });
  check('checkout invoice issued', issued.status === 200 && /^INV-\d{4}-\d{6}$/.test(issued.data?.invoice?.invoiceNumber || ''), issued.data);

  const payRes = await api.post(
    `/api/invoices/${invoiceId}/payments`,
    { amount: 350, method: 'cash', idempotencyKey: `wf-${TAG}-1` },
    { headers: adminAuth }
  );
  check('collection recorded with receipt number', payRes.status === 201 && /^RCPT-\d{4}-\d{6}$/.test(payRes.data?.payment?.receiptNumber || ''), payRes.data);

  /* Reception display mirror follows the canonical flow */
  const apptMirror = await AppointmentModel.findById(appointmentId).select('isPaid paidAt').lean<{ isPaid: boolean }>();
  check('appointment isPaid mirror set by collection', apptMirror?.isPaid === true, apptMirror);

  /* Over-collection must be impossible */
  const payAgain = await api.post(
    `/api/invoices/${invoiceId}/payments`,
    { amount: 100, method: 'cash' },
    { headers: adminAuth }
  );
  check('over-collection rejected with 409', payAgain.status === 409, payAgain.data);

  console.log('▶ STEP 13 — finance report reflects the revenue');
  const reportRes = await api.get(`/api/finance/report?from=${iso(today)}&to=${iso(today)}`, { headers: adminAuth });
  const revenue = Number(reportRes.data?.report?.summary?.totalRevenue ?? reportRes.data?.totals?.totalRevenue ?? -1);
  check('finance report includes the collected revenue', revenue >= 350, reportRes.data);

  console.log('▶ STEP 14 — RBAC: doctors never see money');
  /* Scope to THIS RUN's doctor: the shared dev DB accumulates same-day rows
     from repeated suite runs, so an unfiltered page-1 lookup is not
     deterministic. The assertion itself is unchanged. */
  const docAll = await api.get(`/api/appointments/all?doctorId=${doctorId}&page=1&limit=20`, { headers: doctorAuth });
  const rows: any[] = Array.isArray(docAll.data?.appointments) ? docAll.data.appointments : [];
  const mine = rows.find((r) => String(r._id) === String(appointmentId));
  check('doctor can list appointments for clinical work', docAll.status === 200 && rows.length >= 0, docAll.status);
  check("doctor's appointment payload has no amount/isPaid", !!mine && !('amount' in mine) && !('isPaid' in mine), mine ? Object.keys(mine) : 'row not found');

  console.log('▶ STEP 15 — audit trail captured the workflow');
  const auditRes = await api.get('/api/audit-logs?action=payments.create&page=1&limit=10', { headers: adminAuth });
  const auditRows: any[] = Array.isArray(auditRes.data?.logs) ? auditRes.data.logs : auditRes.data?.data || [];
  check('hospital admin now has audit.view and sees the payment audit entry', auditRes.status === 200 && auditRows.some((r) => r.action === 'payments.create'), {
    status: auditRes.status,
    sample: auditRows[0]?.action,
  });

  /* Prescription cancellation path */
  console.log('▶ STEP 16 — prescription withdrawal');
  const cancelRx = await api.put(`/api/prescriptions/${prescriptionId}/cancel`, { reason: 'خطأ دوائي' }, { headers: doctorAuth });
  check('prescriber can cancel a prescription', cancelRx.status === 200 && cancelRx.data?.prescription?.isCancelled === true, cancelRx.data);
  const cancelRxAgain = await api.put(`/api/prescriptions/${prescriptionId}/cancel`, {}, { headers: doctorAuth });
  check('double cancellation rejected with 409', cancelRxAgain.status === 409, cancelRxAgain.data);

  /* ================= SUMMARY ================= */
  console.log('────────────────────────────────────────');
  console.log(`E2E RESULT: ${passed} passed, ${failed} failed`);
  if (failures.length) {
    console.log('Failed checks:');
    failures.forEach((f) => console.log(`  - ${f}`));
  }
  console.log(`Tag for cleanup/inspection: e2e-${TAG}`);

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('\n💥 E2E run crashed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
