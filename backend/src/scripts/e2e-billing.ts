/**
 * E2E PROOF — Services Catalog + Invoicing + Payments (Phase 4)
 * =============================================================
 * Runs against a LIVE server. Exercises the whole billing surface:
 * catalog CRUD, invoice lifecycle, partial/full payments, ledger,
 * idempotency, cancellation guards, receipts, RBAC, patient scoping.
 *
 * Prereqs: server running on :5000, seeded users.
 */
import axios, { AxiosInstance } from 'axios';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Payment from '../models/Payment';
import FinancialTransaction from '../models/FinancialTransaction';
import Invoice from '../models/Invoice';

dotenv.config();

const API = process.env.E2E_API_URL || 'http://localhost:5000/api';
const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const MARKER = `BILLING-E2E-${Date.now()}`;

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

async function login(email: string): Promise<string> {
  const res = await axios.post(`${API}/auth/login`, { email, password: '123456' });
  if (!res.data?.token) throw new Error(`login failed for ${email}: ${JSON.stringify(res.data).slice(0, 150)}`);
  return res.data.token;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  BILLING E2E — SERVICES · INVOICES · PAYMENTS');
  console.log('════════════════════════════════════════\n');

  /* ---------- 0) identities — deterministic, self-provisioned ---------- */
  const { default: User } = await import('../models/User');
  const { default: Patient } = await import('../models/Patient');

  const loginAs = async (email: string): Promise<string> => {
    let lastErr: unknown;
    for (const pw of ['123456', 'Passw0rd!123']) {
      try {
        const res = await axios.post(`${API}/auth/login`, { email, password: pw });
        if (res.data?.token) return res.data.token;
        lastErr = new Error(JSON.stringify(res.data).slice(0, 120));
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr ?? new Error(`login failed for ${email}`);
  };

  const loginAny = async (role: string): Promise<string> => {
    /* Match password hashes locally first — avoids burning rate-limited login attempts */
    const bcrypt = (await import('bcryptjs')).default;
    const knownPws = ['123456', 'Passw0rd!123'];
    const candidates = await User.find({ role }).sort({ createdAt: -1 }).limit(10).select('email password').lean();
    for (const c of candidates) {
      if (!c.email || !c.password) continue;
      for (const pw of knownPws) {
        if (await bcrypt.compare(pw, String(c.password))) return loginAs(c.email);
      }
    }
    throw new Error(`no ${role} user with a known password`);
  };

  /* Fresh identity with a known password — permissions come from role constants
     computed at login; doctors additionally need a profile row to pass login guards */
  const provisionRole = async (role: string): Promise<string> => {
    const email = `billing-${role}-${Date.now()}@test.local`;
    const u = await User.create({ name: `فواتير ${role}`, email, password: '123456', role });
    if (role === 'doctor') {
      const { default: Doctor } = await import('../models/Doctor');
      await Doctor.create({
        user: u._id,
        specialty: 'طبيب عام',
        gender: 'male',
        employmentStatus: 'active',
        isApproved: true,
      });
    }
    return loginAs(email);
  };

  const provisionPatientIdentity = async (): Promise<string> => {
    const email = `billing-pat-${Date.now()}@test.local`;
    const u = await User.create({ name: 'مريض فواتير', email, password: '123456', role: 'patient' });
    await Patient.create({ user: u._id, gender: 'ذكر' });
    return loginAs(email);
  };

  const step = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      throw new Error(`[identity:${label}] ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const adminToken = process.env.E2E_ADMIN_EMAIL
    ? await login(process.env.E2E_ADMIN_EMAIL)
    : await step('admin', () => loginAny('hospital_admin').catch(() => provisionRole('hospital_admin')));
  const admin = client(adminToken);
  const receptionist = client(await step('receptionist', () => provisionRole('receptionist')));
  const accountant = client(await step('accountant', () => provisionRole('accountant')));
  const doctor = client(await step('doctor', () => provisionRole('doctor')));
  const patientToken = await step(
    'patient',
    async () => await login('patient@test.com').catch(() => loginAny('patient')).catch(() => provisionPatientIdentity())
  );
  const patient = client(patientToken);

  const me = await axios.get(`${API}/auth/me`, { headers: { Authorization: `Bearer ${patientToken}` } });
  const patientUserId =
    me.data?.user?.id || me.data?.user?._id || me.data?.data?.user?._id;
  check('patient identity resolved', Boolean(patientUserId));

  /* ---------- 1) catalog: admin creates service ---------- */
  const svcCode = `E2E_${MARKER.slice(-8)}`;
  const created = await admin.post('/services', {
    code: svcCode.toLowerCase(),
    name: 'خدمة اختبار فواتير',
    category: 'lab',
    defaultPrice: 250.555,
    description: MARKER,
  });
  check(
    'admin creates service (code normalized to upper, price rounded)',
    created.status === 201 && created.data?.service?.code === svcCode && created.data.service.defaultPrice === 250.56,
    created.data
  );
  const serviceId = created.data?.service?._id;

  /* ---------- 2) duplicate code rejected ---------- */
  const dup = await admin.post('/services', { code: svcCode, name: 'مكرر', defaultPrice: 10 });
  check('duplicate service code rejected', [400, 409, 500].includes(dup.status), dup.status);

  /* ---------- 3) validation: bad payload ---------- */
  const badSvc = await admin.post('/services', { code: 'x!', name: '', defaultPrice: -5 });
  check('invalid service rejected with field messages', badSvc.status === 400 && !!badSvc.data?.errors, badSvc.data);

  /* ---------- 4) receptionist blocked from managing catalog ---------- */
  const forbiddenCreate = await receptionist.post('/services', { code: 'NOPE_1', name: 'لا', defaultPrice: 1 });
  check('receptionist cannot create services (RBAC)', forbiddenCreate.status === 403, forbiddenCreate.status);

  /* ---------- 5) resolve patient — MUST own the logged-in patient identity
     so receipt-ownership checks are self-consistent regardless of DB order */
  const { default: PatientModel } = await import('../models/Patient');
  let patientDoc = await PatientModel.findOne({ user: patientUserId }).lean<{ _id?: unknown }>();
  if (!patientDoc) {
    const email = `billing-owner-${Date.now()}@test.local`;
    const u = await User.create({ name: 'مريض فواتير مالك', email, password: '123456', role: 'patient' });
    patientDoc = await PatientModel.create({ user: u._id, gender: 'ذكر' });
  }
  check('a patient record is available', Boolean(patientDoc?._id));

  /* ---------- 6) create draft invoice (qty 2 + level discount) ---------- */
  const invRes = await receptionist.post('/invoices', {
    patientId: patientDoc._id,
    items: [{ serviceId, quantity: 2 }],
    invoiceDiscount: 50,
    notes: MARKER,
  });
  check('draft invoice created', invRes.status === 201 && invRes.data?.invoice, invRes.data);
  const inv = invRes.data?.invoice || {};
  // catalog price rounds to 250.56 ; gross 2×250.56 = 501.12 ; − level 50 → 451.12
  check('totals computed from catalog only', inv.subtotal === 501.12 && inv.total === 451.12, {
    subtotal: inv.subtotal,
    total: inv.total,
  });
  check('invoiceNumber assigned INV-YYYY-NNNNNN', /^INV-\d{4}-\d{6}$/.test(inv.invoiceNumber || ''), inv.invoiceNumber);
  check('starts as draft/unpaid', inv.status === 'draft' && inv.paymentStatus === 'unpaid', inv.status);
  const invoiceId = inv._id;

  /* ---------- 7) doctor cannot see invoices ---------- */
  const docView = await doctor.get('/invoices');
  check('doctor blocked from invoices list (RBAC)', docView.status === 403, docView.status);

  /* ---------- 8) edit while draft — level discount carries over by design ---------- */
  const edited = await receptionist.put(`/invoices/${invoiceId}`, {
    items: [{ serviceId, quantity: 1 }],
    notes: `${MARKER}-edited`,
  });
  // new gross 250.56 − carried level discount 50 → 200.56
  check('draft editable, level discount preserved', edited.status === 200 && edited.data?.invoice?.total === 200.56, edited.data?.invoice?.total);
  const INV_TOTAL = 200.56;

  /* ---------- 9) issue ---------- */
  const issued = await receptionist.post(`/invoices/${invoiceId}/issue`);
  check('issued', issued.status === 200 && issued.data?.invoice?.status === 'issued', issued.data);

  /* ---------- 10) edit after issue blocked ---------- */
  const lateEdit = await receptionist.put(`/invoices/${invoiceId}`, { items: [{ serviceId, quantity: 9 }] });
  check('issued invoice not editable', lateEdit.status === 409, lateEdit.status);

  /* ---------- 11) partial payment ---------- */
  const pay1 = await receptionist.post(`/invoices/${invoiceId}/payments`, {
    amount: 100,
    method: 'cash',
    idempotencyKey: `${MARKER}-P1`,
  });
  check('partial payment recorded', pay1.status === 201 && pay1.data?.payment?.amount === 100, pay1.data);
  check(
    'invoice flips to partially_paid/partial',
    pay1.data?.invoice?.status === 'partially_paid' && pay1.data.invoice.paymentStatus === 'partial',
    pay1.data?.invoice
  );
  check('balance reduced', pay1.data?.invoice?.balance === INV_TOTAL - 100, pay1.data?.invoice?.balance);

  /* ---------- 12) idempotent retry returns SAME payment ---------- */
  const payRetry = await receptionist.post(`/invoices/${invoiceId}/payments`, {
    amount: 100,
    method: 'cash',
    idempotencyKey: `${MARKER}-P1`,
  });
  check(
    'idempotent retry returns existing payment (no double charge)',
    payRetry.status === 201 && String(payRetry.data?.payment?._id) === String(pay1.data?.payment?._id),
    payRetry.data
  );

  /* ---------- 13) overpay rejected ---------- */
  const overpay = await receptionist.post(`/invoices/${invoiceId}/payments`, { amount: 999, method: 'cash' });
  check('overpayment rejected safely', [400, 409].includes(overpay.status), overpay.status);

  /* ---------- 14) settle remainder ---------- */
  const pay2 = await receptionist.post(`/invoices/${invoiceId}/payments`, { amount: INV_TOTAL - 100, method: 'card' });
  check('final payment settles balance', pay2.status === 201 && pay2.data?.invoice?.status === 'paid', pay2.data);

  /* ---------- 15) ledger integrity for this invoice's payments ---------- */
  const paymentIds = (await Payment.find({ invoice: invoiceId })).map((p) => p._id);
  const ledgerRows = await FinancialTransaction.countDocuments({ payment: { $in: paymentIds }, source: 'payment', type: 'collection' });
  check('one collection transaction per payment', ledgerRows === 2, ledgerRows);
  const sumTx = await FinancialTransaction.aggregate([
    { $match: { payment: { $in: paymentIds } } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  check('ledger total == amountPaid', Math.abs((sumTx[0]?.total || 0) - INV_TOTAL) < 0.001, sumTx[0]?.total);

  /* ---------- 16) cancel-after-payment blocked; cancel unpaid works ---------- */
  const cancelPaid = await admin.post(`/invoices/${invoiceId}/cancel`, { reason: 'خطأ تجريبي' });
  check('cancelling a PAID invoice blocked', cancelPaid.status === 409, cancelPaid.status);

  const inv2 = await receptionist.post('/invoices', {
    patientId: patientDoc._id,
    items: [{ serviceId, quantity: 1 }],
  });
  await receptionist.post(`/invoices/${inv2.data?.invoice?._id}/issue`);
  const cancelOk = await admin.post(`/invoices/${inv2.data?.invoice?._id}/cancel`, { reason: 'إلغاء تجريبي مشروع' });
  check('unpaid issued invoice cancellable', cancelOk.status === 200 && cancelOk.data?.invoice?.status === 'cancelled', cancelOk.data);
  const payCancelled = await receptionist.post(`/invoices/${inv2.data?.invoice?._id}/payments`, { amount: 10, method: 'cash' });
  check('payment against cancelled invoice rejected', payCancelled.status === 409, payCancelled.status);

  /* ---------- 17) draft deletion ---------- */
  const inv3 = await receptionist.post('/invoices', { patientId: patientDoc._id, items: [{ serviceId, quantity: 1 }] });
  const delDraft = await receptionist.delete(`/invoices/${inv3.data?.invoice?._id}`);
  check('draft deletable', delDraft.status === 200, delDraft.status);
  const delIssued = await receptionist.delete(`/invoices/${invoiceId}`);
  check('non-draft not deletable', delIssued.status === 409, delIssued.status);

  /* ---------- 18) receipt payload — staff, owner, and stranger ---------- */
  const receiptStaff = await receptionist.get(`/payments/${pay1.data?.payment?._id}/receipt`);
  const r = receiptStaff.data?.receipt || {};
  check(
    'staff receipt exposes hospital+amount, never credentials',
    receiptStaff.status === 200 && !!r.hospitalName && r.amountPaid === 100 && !('password' in r),
    r
  );
  const receiptOwner = await patient.get(`/payments/${pay2.data?.payment?._id}/receipt`);
  check(
    'owning patient can print own receipt',
    receiptOwner.status === 200 && receiptOwner.data?.receipt?.amountPaid === INV_TOTAL - 100,
    receiptOwner.status
  );
  const strangerToken = await (async () => {
    const { default: User } = await import('../models/User');
    const { default: Patient } = await import('../models/Patient');
    const email = `billing-stranger-${Date.now()}@test.local`;
    const u = await User.create({ name: 'مريض آخر', email, password: '123456', role: 'patient' });
    await Patient.create({ user: u._id, gender: 'ذكر' });
    return loginAs(email);
  })();
  const receiptStranger = await client(strangerToken).get(`/payments/${pay2.data?.payment?._id}/receipt`);
  check("stranger patient blocked from others' receipts", receiptStranger.status === 403, receiptStranger.status);

  /* ---------- 19) patient scoping: sees own invoices/payments only ---------- */
  const myInvoices = await patient.get('/invoices/my');
  check('patient can list own invoices', myInvoices.status === 200 && Array.isArray(myInvoices.data?.invoices), myInvoices.status);
  const staffListAsPatient = await patient.get('/invoices');
  check('patient blocked from staff invoice list', staffListAsPatient.status === 403, staffListAsPatient.status);
  const myPayments = await patient.get('/payments/my');
  check('patient can list own payments', myPayments.status === 200, myPayments.status);

  /* ---------- 20) finance report carries billing summary ---------- */
  const report = await accountant.get('/finance/report', { params: { period: 'month' } });
  const s = report.data?.report?.summary || {};
  check(
    'finance report includes billedRevenue/collected/outstanding',
    report.status === 200 && typeof s.billedRevenue === 'number' && typeof s.collected === 'number' && typeof s.outstanding === 'number',
    s
  );
  check(
    'collected ≤ billed and outstanding == billed − collected',
    s.collected <= s.billedRevenue + 0.001 && Math.abs(s.outstanding - (s.billedRevenue - s.collected)) < 0.01,
    s
  );

  /* ---------- cleanup ---------- */
  const fixtureInvoices = await Invoice.find({ notes: { $in: [MARKER, `${MARKER}-edited`] } }).select('_id').lean();
  const fixtureInvoiceIds = fixtureInvoices.map((invoice) => invoice._id);
  await Payment.deleteMany({
    $or: [
      { notes: { $regex: '^BILLING-E2E-' } },
      ...(fixtureInvoiceIds.length ? [{ invoice: { $in: fixtureInvoiceIds } }] : []),
    ],
  }).catch(() => {});
  await Invoice.deleteMany({ _id: { $in: fixtureInvoiceIds } }).catch(() => {});

  console.log('\n────────────────────────────────────────');
  console.log(`RESULT: ${pass} passed, ${fail} failed`);
  console.log('────────────────────────────────────────\n');
  await mongoose.disconnect();
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('FATAL:', err instanceof Error ? err.message : err);
  try {
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
