/**
 * CONCURRENCY PROOF — payment recording under parallel load
 * =========================================================
 * Proves the atomic conditional-update design prevents overpayment:
 *
 *   A) 10 workers race to pay a 500 EGP invoice with 500 EGP each:
 *        - EXACTLY ONE succeeds
 *        - losers fail safely (exceeds-balance / already-paid guards)
 *        - amountPaid == total == 500, balance == 0
 *        - exactly ONE financial transaction anchored to the payment
 *
 *   B) 2 workers pay 300 each against 500:
 *        - at most one can fully succeed (300+300 > 500)
 *        - successes sum ≤ 500, balance never negative
 *        - one ledger row per successful payment (no duplicates)
 *
 * Standalone Mongo (no transactions): safety comes from the conditional
 * update filter itself, which is exactly what this script demonstrates.
 */
import mongoose from 'mongoose';
import User from '../models/User';
import Patient from '../models/Patient';
import Service from '../models/Service';
import Invoice from '../models/Invoice';
import Payment from '../models/Payment';
import FinancialTransaction from '../models/FinancialTransaction';
import { createInvoice, assignInvoiceNumber, issueInvoice } from '../services/invoiceService';
import { recordPayment } from '../services/paymentService';

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const MARKER = 'CONCURRENCY-PROOF';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   ✅ ${name}`);
  } else {
    fail++;
    console.log(`   ❌ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

async function makeFixture(totalPrice: number): Promise<{ invoiceId: string; actorId: string }> {
  const actor = await User.findOne({ role: 'hospital_admin' });
  if (!actor) throw new Error('No hospital_admin user — run seed first');
  const patientUser =
    (await User.findOne({ email: 'patient@test.com' })) ||
    (await User.create({ name: 'Concurrency Dummy', email: `cc-${Date.now()}@test.com`, password: '123456', role: 'patient' }));
  const patient =
    (await Patient.findOne({ user: patientUser._id })) ||
    (await Patient.create({ user: patientUser._id, gender: 'ذكر' }));

  /* Dedicated fixed-price service keeps the catalog-only pricing invariant */
  const service = await Service.findOneAndUpdate(
    { code: `PROOF_${totalPrice}` },
    {
      $setOnInsert: {
        code: `PROOF_${totalPrice}`,
        name: 'Concurrency proof item',
        category: 'other',
        defaultPrice: totalPrice,
        createdBy: actor._id,
      },
    },
    { upsert: true, new: true }
  );

  const draft = await createInvoice({
    patientId: String(patient._id),
    items: [{ serviceId: String(service._id), quantity: 1 }],
    notes: MARKER,
    actorId: String(actor._id),
  });
  const numbered = await assignInvoiceNumber(draft);
  const issued = await issueInvoice(String(numbered._id), String(actor._id));
  return { invoiceId: String(issued._id), actorId: String(actor._id) };
}

async function cleanup(): Promise<void> {
  const invoices = await Invoice.find({ notes: MARKER });
  const invoiceIds = invoices.map((i) => i._id);
  await Payment.deleteMany({ invoice: { $in: invoiceIds } });
  await FinancialTransaction.deleteMany({ invoice: { $in: invoiceIds }, source: 'payment' });
  await Invoice.deleteMany({ _id: { $in: invoiceIds } });
  await Service.deleteMany({ code: /^PROOF_/ });
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  CONCURRENT PAYMENTS PROOF');
  console.log('════════════════════════════════════════\n');

  await cleanup();

  /* ---------- Scenario A: 10 × 500 on a 500 invoice ---------- */
  console.log('A) 10 concurrent payments of 500 on a 500 invoice');
  const a = await makeFixture(500);

  const resultsA = await Promise.allSettled(
    Array.from({ length: 10 }, (_, i) =>
      recordPayment({
        invoiceId: a.invoiceId,
        amount: 500,
        method: 'cash',
        notes: `${MARKER}-A`,
        receivedByUserId: a.actorId,
        idempotencyKey: i === 0 ? undefined : undefined, // distinct attempts on purpose
      })
    )
  );
  const okA = resultsA.filter((r) => r.status === 'fulfilled').length;
  const rejectedA = resultsA.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
  const reasons = rejectedA.map((r) => (r.reason as Error).message).filter((m, i, arr) => arr.indexOf(m) === i);

  check('exactly one payment succeeded', okA === 1, { okA });
  check('nine attempts failed', rejectedA.length === 9);
  check(
    'failures are safe guard errors (no crashes/timeouts)',
    reasons.every((m) => /رصيد|مدفوعة|ملغاة|غير موجودة|مسودة/.test(m)),
    reasons
  );

  const invA = await Invoice.findById(a.invoiceId);
  check('amountPaid == 500', invA?.amountPaid === 500, invA?.amountPaid);
  check('balance == 0', invA?.balance === 0, invA?.balance);
  check('invoice status == paid', invA?.status === 'paid', invA?.status);
  check('paymentStatus == paid', invA?.paymentStatus === 'paid', invA?.paymentStatus);

  const paymentsA = await Payment.find({ invoice: a.invoiceId });
  check('exactly one Payment document', paymentsA.length === 1, paymentsA.length);
  const txA = await FinancialTransaction.countDocuments({ payment: paymentsA[0]?._id, source: 'payment' });
  check('exactly one ledger transaction for that payment', txA === 1, txA);

  /* ---------- Scenario B: 2 × 300 on a 500 invoice ---------- */
  console.log('\nB) 2 concurrent payments of 300 on a 500 invoice');
  const b = await makeFixture(500);
  const resultsB = await Promise.allSettled([
    recordPayment({ invoiceId: b.invoiceId, amount: 300, method: 'cash', notes: `${MARKER}-B`, receivedByUserId: b.actorId }),
    recordPayment({ invoiceId: b.invoiceId, amount: 300, method: 'card', notes: `${MARKER}-B`, receivedByUserId: b.actorId }),
  ]);
  const okB = resultsB.filter((r) => r.status === 'fulfilled').length;

  const invB = await Invoice.findById(b.invoiceId);
  const paidB = invB?.amountPaid ?? 0;
  check('at least one succeeded and at most one', okB >= 1 && okB <= 2 && paidB > 0, { okB });
  check('collected ≤ 500', paidB <= 500, paidB);
  check('balance never negative', (invB?.balance ?? 0) >= 0, invB?.balance);
  if (okB === 2) {
    // both landed only if serialized as 300 then remaining 200? NO — fixed 300 amounts:
    // second must be rejected since 300+300>500. Reaching here means a logic bug.
    check('two full 300s should be impossible on 500', false, { paidB });
  }
  const paymentsB = await Payment.find({ invoice: b.invoiceId });
  const txB = await FinancialTransaction.countDocuments({
    payment: { $in: paymentsB.map((p) => p._id) },
    source: 'payment',
  });
  check('one ledger row per successful payment', txB === paymentsB.length, { txB, payments: paymentsB.length });

  /* ---------- Summary ---------- */
  await cleanup();
  await mongoose.disconnect();
  console.log('\n────────────────────────────────────────');
  console.log(`RESULT: ${pass} passed, ${fail} failed`);
  console.log('────────────────────────────────────────\n');
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('FATAL:', err);
  try {
    await cleanup();
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
