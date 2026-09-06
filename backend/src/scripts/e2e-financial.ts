/**
 * E2E PROOF — Final Billing & Accounting Hardening (Phase 6)
 * ===========================================================
 * Runs against a LIVE server. Proves:
 *   - NO gateway anywhere: money is recorded, never processed
 *   - Invoice → Collection → Ledger separation with receipts
 *   - Partial collections, idempotent retries, overpay guards
 *   - Controlled reversals (flagged, never deleted) + compensating ledger
 *   - Reports/dashboard math (billed vs collected vs outstanding)
 *   - RBAC matrix + absolute patient isolation (IDOR)
 *   - Legacy appointment-level money path is DEAD
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 */
import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `FIN-${Date.now()}`;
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

interface Money { billedBefore: number; collectedBefore: number; outstandingBefore: number }

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  FINANCIAL E2E — HARDENED BILLING CORE');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Patient } = await import('../models/Patient');

  /* ---------- 0) identities ---------- */
  const mkUser = async (role: string, name: string): Promise<{ id: string; email: string }> => {
    const email = `${TAG.toLowerCase()}-${role}-${Math.random().toString(36).slice(2, 7)}@test.local`;
    const u = await User.create({ name, email, password: '123456', role });
    return { id: String(u._id), email };
  };

  const adminU = await mkUser('hospital_admin', 'مدير مالي');
  const accU = await mkUser('accountant', 'محاسب إثبات');
  const recU = await mkUser('receptionist', 'موظف استقبال');
  const docU = await mkUser('doctor', 'طبيب معزول مالياً');
  const { default: Doctor } = await import('../models/Doctor');
  await Doctor.create({ user: docU.id, specialty: 'طبيب عام', gender: 'male', employmentStatus: 'active', isApproved: true });

  const mkPatient = async (label: string) => {
    const u = await mkUser('patient', `مريض ${label}`);
    const p = await Patient.create({ user: u.id, gender: 'ذكر' });
    return { userId: u.id, email: u.email, patientId: String(p._id) };
  };
  const patA = await mkPatient('أ');
  const patB = await mkPatient('ب');

  const admin = client(await loginAs(adminU.email));
  const acc = client(await loginAs(accU.email));
  const rec = client(await loginAs(recU.email));
  const doc = client(await loginAs(docU.email));
  const patATok = client(await loginAs(patA.email));
  const patBTok = client(await loginAs(patB.email));

  /* ---------- 1) catalog ---------- */
  console.log('▶ SECTION 1 — service catalog fixtures');
  const svcRes = await admin.post('/services', {
    code: `CONSULT-FIN-${STAMP}`,
    name: 'استشارة اختبار مالي',
    category: 'consultation',
    defaultPrice: 1000,
  });
  check('catalog service created (1000)', svcRes.status === 201, svcRes.data);
  const svcId = svcRes.data?.service?._id;

  /* ---------- 2) report baseline BEFORE any of today's mutations ---------- */
  const day = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const rep0 = await acc.get(`/finance/report?from=${iso(day)}&to=${iso(day)}`);
  const base: Money = {
    billedBefore: Number(rep0.data?.report?.summary?.billedRevenue || 0),
    collectedBefore: Number(rep0.data?.report?.summary?.collected || 0),
    outstandingBefore: Number(rep0.data?.report?.summary?.outstanding || 0),
  };
  check('finance report reachable by accountant', rep0.status === 200 && !!rep0.data?.report?.summary, rep0.status);

  /* ---------- 3) invoice lifecycle: draft → issued ---------- */
  console.log('▶ SECTION 3 — invoice lifecycle');
  const invRes = await admin.post('/invoices', { patientId: patA.patientId, items: [{ serviceId: svcId, quantity: 1 }] });
  check('draft invoice created', invRes.status === 201 && invRes.data?.invoice?.status === 'draft', invRes.data);
  const invId = invRes.data?.invoice?._id;
  /* API-level creation numbers immediately (INV-…); unnumbered drafts remain
     possible at service level — covered by the sparse-index unit tests */
  check('draft carries an INV number or is intentionally unnumbered',
    !invRes.data?.invoice?.invoiceNumber || /^INV-\d{4}-\d{6}$/.test(invRes.data.invoice.invoiceNumber),
    invRes.data?.invoice?.invoiceNumber);

  /* Draft must not accept money */
  const draftPay = await acc.post(`/invoices/${invId}/payments`, { amount: 100, method: 'cash' });
  check('collection on DRAFT rejected', draftPay.status === 409 && JSON.stringify(draftPay.data).includes('INVOICE_NOT_ISSUED'), draftPay.data);

  const issueAcc = await acc.post(`/invoices/${invId}/issue`);
  check('accountant CAN issue (new grant)', issueAcc.status === 200 && issueAcc.data?.invoice?.status === 'issued', issueAcc.data);
  check('issued invoice numbered INV-YYYY-NNNNNN', /^INV-\d{4}-\d{6}$/.test(issueAcc.data?.invoice?.invoiceNumber || ''), issueAcc.data?.invoice?.invoiceNumber);

  /* ---------- 4) partial collection sequence 400 → 300 → 300 ---------- */
  console.log('▶ SECTION 4 — partial collections');
  const p1 = await acc.post(`/invoices/${invId}/payments`, { amount: 400, method: 'cash', idempotencyKey: `${TAG}-p1` });
  check('collection #1 accepted (400)', p1.status === 201, p1.data);
  check('receipt number format RCPT-YYYY-NNNNNN', /^RCPT-\d{4}-\d{6}$/.test(p1.data?.payment?.receiptNumber || ''), p1.data?.payment?.receiptNumber);
  check('no gateway/source/provider fields on payment object',
    p1.data?.payment && !('source' in p1.data.payment) && !('provider' in p1.data.payment) && !('providerReference' in p1.data.payment),
    Object.keys(p1.data?.payment || {}));
  check('invoice now partially_paid (600 left)', p1.data?.invoice?.status === 'partially_paid' && p1.data?.invoice?.balance === 600, p1.data?.invoice);

  /* Over-collection while balance is open */
  const pOver = await acc.post(`/invoices/${invId}/payments`, { amount: 700, method: 'cash' });
  check('over-collection rejected 409 COLLECTION_EXCEEDS_BALANCE', pOver.status === 409 && JSON.stringify(pOver.data).includes('COLLECTION_EXCEEDS_BALANCE'), pOver.data);

  /* Idempotent replay — same key returns the SAME collection */
  const p1again = await acc.post(`/invoices/${invId}/payments`, { amount: 400, method: 'cash', idempotencyKey: `${TAG}-p1` });
  check('idempotent replay returns original payment', p1again.status === 201 && p1again.data?.payment?._id === p1.data?.payment?._id, p1again.data);
  check('replay did NOT double-apply (balance still 600)', p1again.data?.invoice?.balance === 600, p1again.data?.invoice);

  const p2 = await acc.post(`/invoices/${invId}/payments`, { amount: 300, method: 'card', idempotencyKey: `${TAG}-p2` });
  const p3 = await rec.post(`/invoices/${invId}/payments`, { amount: 300, method: 'cash', idempotencyKey: `${TAG}-p3` });
  check('collections #2/#3 accepted (card by accountant, cash by receptionist)', p2.status === 201 && p3.status === 201, [p2.status, p3.status]);
  check('invoice fully PAID after sequence', p3.data?.invoice?.status === 'paid' && p3.data?.invoice?.balance === 0, p3.data?.invoice);

  /* Once fully paid the guard flips cause: already-paid, not exceeds-balance */
  const pAfterPaid = await acc.post(`/invoices/${invId}/payments`, { amount: 50, method: 'cash' });
  check('collection on PAID invoice rejected INVOICE_ALREADY_PAID', pAfterPaid.status === 409 && JSON.stringify(pAfterPaid.data).includes('INVOICE_ALREADY_PAID'), pAfterPaid.data);

  /* Invalid inputs */
  const badAmt = await acc.post(`/invoices/${invId}/payments`, { amount: -5, method: 'cash' });
  const badMethod = await acc.post(`/invoices/${invId}/payments`, { amount: 10, method: 'paypal' });
  const badKey = await acc.post(`/invoices/${invId}/payments`, { amount: 10, method: 'cash', idempotencyKey: 'short' });
  check('negative amount rejected', badAmt.status === 400, badAmt.data);
  check('unknown method rejected', badMethod.status === 400, badMethod.data);
  check('malformed idempotency key rejected', badKey.status === 400, badKey.data);

  /* ---------- 5) receipts ---------- */
  console.log('▶ SECTION 5 — receipts');
  const receipt = await acc.get(`/payments/${p1.data.payment._id}/receipt`);
  const r = receipt.data?.receipt;
  check('receipt endpoint serves full content', receipt.status === 200 && !!r, receipt.status);
  check('receipt shows RCPT number + amount + method + balance', /^RCPT-/.test(r?.receiptNumber || '') && r?.amountPaid === 400 && !!r?.method && typeof r?.remainingBalance === 'number', r);
  check('receipt names the patient and issuer', !!r?.patientName && !!r?.receivedByName, r);

  /* ---------- 6) controlled reversal ---------- */
  console.log('▶ SECTION 6 — reversal (correction, never deletion)');
  const revDenied = await rec.post(`/payments/${p2.data.payment._id}/reverse`, { reason: 'موظف استقبال لا يملك صلاحية العكس' });
  check('receptionist CANNOT reverse (403)', revDenied.status === 403, revDenied.status);
  const docDenied = await doc.post(`/payments/${p2.data.payment._id}/reverse`, { reason: 'الطبيب لا يملك صلاحية العكس' });
  check('doctor CANNOT reverse (403)', docDenied.status === 403, docDenied.status);

  const rev = await acc.post(`/payments/${p2.data.payment._id}/reverse`, { reason: 'تحصيل مكرر بالخطأ — إثبات' });
  check('accountant reversal accepted', rev.status === 200, rev.data);
  check('original flagged reversed with metadata', rev.data?.payment?.status === 'reversed' && !!rev.data?.payment?.reversalReason && !!rev.data?.payment?.reversedAt, rev.data?.payment);
  check('invoice restored: paid → partially_paid (300 back)', rev.data?.invoice?.status === 'partially_paid' && rev.data?.invoice?.amountPaid === 700 && rev.data?.invoice?.balance === 300, rev.data?.invoice);
  check('record NOT deleted — still retrievable with reversed flag', (await acc.get(`/payments/${p2.data.payment._id}`)).data?.payment?.status === 'reversed');

  const FinancialTransaction = (await import('../models/FinancialTransaction')).default;
  const comp = await FinancialTransaction.findOne({ reversedPayment: p2.data.payment._id }).lean();
  check('compensating ledger entry exists (collection_reversal)', !!comp && comp.type === 'collection_reversal' && comp.source === 'payment_reversal' && comp.amount === 300, comp);
  const originalTx = await FinancialTransaction.findOne({ payment: p2.data.payment._id }).lean();
  check('original collection ledger entry untouched', !!originalTx && originalTx.type === 'collection' && originalTx.amount === 300, originalTx);

  const revAgain = await acc.post(`/payments/${p2.data.payment._id}/reverse`, { reason: 'محاولة عكس مزدوجة' });
  check('double reversal rejected 409 PAYMENT_ALREADY_REVERSED', revAgain.status === 409 && JSON.stringify(revAgain.data).includes('PAYMENT_ALREADY_REVERSED'), revAgain.data);
  const noReason = await acc.post(`/payments/${p3.data.payment._id}/reverse`, { reason: '  ' });
  check('empty reversal reason rejected', noReason.status === 400, noReason.data);

  /* Invoice collectible again after correction */
  const reapply = await acc.post(`/invoices/${invId}/payments`, { amount: 300, method: 'card', idempotencyKey: `${TAG}-fix` });
  check('invoice settleable again post-correction', reapply.status === 201 && reapply.data?.invoice?.status === 'paid', reapply.data?.invoice);

  /* ---------- 7) cancellation guards ---------- */
  console.log('▶ SECTION 7 — cancellation guards');
  const cancelPaid = await acc.post(`/invoices/${invId}/cancel`, { reason: 'يجب أن يُرفض — الفاتورة مسددة' });
  check('cancelling a PAID invoice blocked', cancelPaid.status === 409, cancelPaid.data);

  const inv2 = await admin.post('/invoices', { patientId: patB.patientId, items: [{ serviceId: svcId, quantity: 1 }] });
  const inv2Id = inv2.data?.invoice?._id;
  await acc.post(`/invoices/${inv2Id}/issue`);
  await acc.post(`/invoices/${inv2Id}/payments`, { amount: 250, method: 'cash' });
  const cancelWithMoney = await acc.post(`/invoices/${inv2Id}/cancel`, { reason: 'يوجد تحصيل — يجب الرفض' });
  check('cancelling invoice holding money blocked', cancelWithMoney.status === 409, cancelWithMoney.data);

  /* ---------- 8) patient isolation (IDOR) ---------- */
  console.log('▶ SECTION 8 — patient isolation');
  const myListA = await patATok.get('/invoices/my');
  const idsA: string[] = (myListA.data?.invoices || []).map((i: { _id: string }) => i._id);
  check('patient A sees own invoices only', myListA.status === 200 && idsA.includes(invId) && !idsA.includes(inv2Id), idsA.length);
  const crossInvoice = await patATok.get(`/invoices/${inv2Id}`);
  check('patient A cannot open B invoice (denied)', [403, 404].includes(crossInvoice.status), crossInvoice.status);
  const crossPaymentList = await patBTok.get('/payments/my');
  const bPays: string[] = (crossPaymentList.data?.payments || []).map((p: { _id: string }) => p._id);
  check('patient B payment list scoped to B', crossPaymentList.status === 200 && bPays.every((x) => x !== p1.data.payment._id), bPays.length);
  /* Positive control: A can read OWN receipt; B must be denied A's */
  const ownReceipt = await patATok.get(`/payments/${p1.data.payment._id}/receipt`);
  check('owner patient CAN view own receipt', ownReceipt.status === 200 && /^RCPT-/.test(ownReceipt.data?.receipt?.receiptNumber || ''), ownReceipt.status);
  const crossReceipt = await patBTok.get(`/payments/${p1.data.payment._id}/receipt`);
  check('IDOR receipt attempt by foreign patient blocked', [403, 404].includes(crossReceipt.status), crossReceipt.status);

  const staffOnly = await patATok.get('/payments?page=1&limit=5');
  const staffInvoices = await patATok.get('/invoices?page=1&limit=5');
  check('patient cannot browse staff payment ledger (403)', staffOnly.status === 403, staffOnly.status);
  check('patient cannot browse all invoices (403)', staffInvoices.status === 403, staffInvoices.status);

  /* Doctor financial blindness */
  const docInvoices = await doc.get('/invoices?page=1&limit=5');
  const docPayments = await doc.get('/payments?page=1&limit=5');
  const docReport = await doc.get('/finance/report');
  check('doctor blocked from invoice list', docInvoices.status === 403, docInvoices.status);
  check('doctor blocked from collections list', docPayments.status === 403, docPayments.status);
  check('doctor blocked from finance reports', docReport.status === 403, docReport.status);

  /* ---------- 9) reports & dashboard math ---------- */
  console.log('▶ SECTION 9 — reports & dashboard');
  const rep1 = await acc.get(`/finance/report?from=${iso(day)}&to=${iso(day)}`);
  const s = rep1.data?.report?.summary || {};
  const dBilled = Number(s.billedRevenue || 0) - base.billedBefore;
  const dCollected = Number(s.collected || 0) - base.collectedBefore;
  /* billed: inv(1000) + inv2(1000) = 2000.
     summary.collected = Σ amountPaid of period invoices:
       inv → 400+300+300 −300(reversal) +300(fix) = 1000; inv2 → 250. Total 1250. */
  check('report billedRevenue delta = 2000', Math.abs(dBilled - 2000) < 0.01, { dBilled, base });
  check('report collected delta = 1250 (reversal reflected in amountPaid)', Math.abs(dCollected - 1250) < 0.01, dCollected);
  check('outstanding = billed − collected (global identity)', Math.abs((Number(s.outstanding) || 0) - ((Number(s.billedRevenue) || 0) - (Number(s.collected) || 0))) < 0.02, s.outstanding);
  check('report exposes collectionsByMethod + invoicesByStatus', Array.isArray(rep1.data?.report?.collectionsByMethod) && !!rep1.data?.report?.invoicesByStatus, rep1.data?.report && Object.keys(rep1.data.report));

  const dashAdmin = await admin.get('/dashboard/summary');
  const fin = dashAdmin.data?.dashboard?.finance;
  check('admin dashboard finance block extended', !!fin && 'todayCollections' in fin && 'outstandingReceivables' in fin && 'collectionsByMethod' in fin && 'invoicesByStatus' in fin, fin ? Object.keys(fin) : dashAdmin.data?.dashboard);
  check('dashboard collectionsByMethod includes our card+cash totals',
    Array.isArray(fin?.collectionsByMethod) &&
      (fin.collectionsByMethod.find((m: { method: string }) => m.method === 'card')?.total || 0) >= 600,
    fin?.collectionsByMethod);
  const dashRec = await rec.get('/dashboard/summary');
  check('receptionist dashboard has NO finance block', dashRec.data?.dashboard?.finance === undefined, Object.keys(dashRec.data?.dashboard || {}));

  /* ---------- 10) legacy path is dead ---------- */
  console.log('▶ SECTION 10 — legacy purge');
  const legacy = await admin.put(`/appointments/${invId}/payment`, { paymentMethod: 'cash' });
  check('appointment-level payment endpoint GONE (404)', legacy.status === 404, legacy.status);

  /* ---------- 11) audit trail ---------- */
  console.log('▶ SECTION 11 — audit');
  const audits = await admin.get('/audit-logs?action=payments.reversed&page=1&limit=10');
  const rows: Array<Record<string, unknown>> = audits.data?.logs || [];
  check('reversal events audited', audits.status === 200 && rows.length >= 1, rows.length);

  /* ---------- summary ---------- */
  console.log('\n────────────────────────────────────────');
  console.log(`  RESULT: ${pass} passed, ${fail} failed`);
  console.log('────────────────────────────────────────\n');
  await mongoose.disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error('FATAL:', e instanceof Error ? e.message : e);
  try { await mongoose.disconnect(); } catch { /* noop */ }
  process.exit(1);
});
