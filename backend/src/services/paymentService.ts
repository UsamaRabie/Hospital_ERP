import mongoose from 'mongoose';
import Invoice, { IInvoiceDocument } from '../models/Invoice';
import Payment, { IPaymentDocument } from '../models/Payment';
import Patient from '../models/Patient';
import FinancialTransaction from '../models/FinancialTransaction';
import { AppError } from './invoiceService';

/* COLLECTION RECORDING — an internal accounting fact, never payment processing.
   The hospital's own terminal/hardware handles the actual money movement; the ERP
   only records that staff member X collected amount Y against invoice Z.

   Concurrency contract (verified by scripts/concurrent-payments.ts):
   - The invoice mutation is a single atomic conditional pipeline update:
       filter: status ∈ {issued, partially_paid} AND balance ≥ amount
       update: amountPaid += amount, balance −= amount,
               status/paymentStatus derived in the same statement
     Two racing collections can therefore never both pass the guard — MongoDB
     serializes the matching and modification of each document.
   - Ledger insertion is anchored on a UNIQUE SPARSE index
     (financialtransactions.payment) → a retried logical operation can never
     produce duplicate ledger entries.
   - When the deployment supports multi-document transactions (replica set)
     everything runs inside one session; on standalone dev servers we fall
     back to the same atomic statements executed sequentially. Either way the
     overpay guarantee comes from the atomic update itself, not the session. */

const supportsTransactions = async (): Promise<boolean> => {
  try {
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    return typeof (hello as { msg?: string }).msg === 'string' && (hello as { msg?: string }).msg!.includes('replica set');
  } catch {
    return false;
  }
};

export interface RecordPaymentInput {
  invoiceId: string;
  amount: number;
  method: 'cash' | 'card' | 'bank_transfer' | 'other';
  referenceNumber?: string;
  notes?: string;
  idempotencyKey?: string;
  receivedByUserId: string;
}

export interface ReverseCollectionInput {
  paymentId: string;
  reason: string;
  actorUserId: string;
}

interface AppliedPayment {
  payment: IPaymentDocument;
  invoice: IInvoiceDocument;
}

async function applyAtomicInvoiceUpdate(
  invoiceId: string,
  amount: number,
  session?: mongoose.ClientSession
): Promise<IInvoiceDocument | null> {
  const filter = {
    _id: new mongoose.Types.ObjectId(invoiceId),
    status: { $in: ['issued', 'partially_paid'] },
    balance: { $gte: amount },
  };
  const update = [
    {
      $set: {
        amountPaid: { $round: [{ $add: ['$amountPaid', amount] }, 2] },
        balance: { $round: [{ $subtract: ['$balance', amount] }, 2] },
      },
    },
    {
      $set: {
        paymentStatus: { $cond: [{ $eq: ['$balance', 0] }, 'paid', 'partial'] },
        status: { $cond: [{ $eq: ['$balance', 0] }, 'paid', 'partially_paid'] },
      },
    },
  ];
  return Invoice.findOneAndUpdate(filter, update, { new: true, session });
}

async function createLedgerEntry(
  payment: IPaymentDocument,
  invoice: IInvoiceDocument,
  actorId: string,
  session?: mongoose.ClientSession
): Promise<void> {
  /* Unique-sparse index on `payment` makes this idempotent per payment */
  await FinancialTransaction.findOneAndUpdate(
    { payment: payment._id },
    {
      type: 'collection',
      source: 'payment',
      amount: payment.amount,
      payment: payment._id,
      invoice: invoice._id,
      patient: payment.patient,
      transactionDate: payment.receivedAt,
      description: `تحصيل دفعة ${payment.paymentNumber} للفاتورة ${invoice.invoiceNumber}`,
      createdBy: actorId,
    },
    { upsert: true, session }
  );
}

/* Precise business error for a failed guard — distinguishes every cause */
async function explainGuardFailure(invoiceId: string): Promise<never> {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة', 'INVOICE_NOT_FOUND');
  if (invoice.status === 'draft')
    throw new AppError(409, 'لا يمكن التحصيل على فاتورة مسودة — يجب إصدارها أولاً', 'INVOICE_NOT_ISSUED');
  if (invoice.status === 'cancelled')
    throw new AppError(409, 'الفاتورة ملغاة ولا يمكن قبول تحصيل عليها', 'INVOICE_CANCELLED');
  if (invoice.status === 'paid' || invoice.balance <= 0)
    throw new AppError(409, 'الفاتورة مدفوعة بالكامل بالفعل', 'INVOICE_ALREADY_PAID');
  throw new AppError(409, `المبلغ يتجاوز المتبقي ${invoice.balance}`, 'COLLECTION_EXCEEDS_BALANCE');
}

export async function recordPayment(input: RecordPaymentInput): Promise<AppliedPayment> {
  if (!(input.amount > 0)) throw new AppError(400, 'قيمة التحصيل يجب أن تكون أكبر من صفر', 'INVALID_AMOUNT');

  /* Idempotent retry: same key returns the original collection untouched */
  if (input.idempotencyKey) {
    const existing = await Payment.findOne({ idempotencyKey: input.idempotencyKey });
    if (existing) {
      const inv = await Invoice.findById(existing.invoice);
      if (inv) return { payment: existing, invoice: inv };
    }
  }

  const invoice = await Invoice.findById(input.invoiceId);
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة', 'INVOICE_NOT_FOUND');

  const patient = await Patient.findById(invoice.patient);
  if (!patient) throw new AppError(500, 'بيانات مريض الفاتورة غير موجودة');

  const useTxn = await supportsTransactions();

  if (useTxn) {
    const session = await mongoose.startSession();
    try {
      let applied!: AppliedPayment;
      await session.withTransaction(async () => {
        applied = await executeSequentially(input, session);
      });
      return applied;
    } finally {
      await session.endSession();
    }
  }

  return executeSequentially(input);
}

/* Shared core: atomic invoice update → collection insert → idempotent ledger entry */
async function executeSequentially(
  input: RecordPaymentInput,
  session?: mongoose.ClientSession
): Promise<AppliedPayment> {
  const updated = await applyAtomicInvoiceUpdate(input.invoiceId, input.amount, session);
  if (!updated) {
    if (session) {
      await session.abortTransaction();
      await explainGuardFailure(input.invoiceId); // always throws
    }
    await explainGuardFailure(input.invoiceId);
  }

  /* Numbers come from atomic counters BEFORE the insert — a '' placeholder
     under the unique index would let two racing collections collide. */
  const { nextPaymentNumber, nextReceiptNumber } = await import('./counterService');
  const [paymentNumber, receiptNumber] = await Promise.all([nextPaymentNumber(), nextReceiptNumber()]);

  const payment = await Payment.create(
    [
      {
        paymentNumber,
        receiptNumber,
        invoice: input.invoiceId,
        patient: updated!.patient,
        amount: input.amount,
        method: input.method,
        receivedBy: input.receivedByUserId,
        receivedAt: new Date(),
        referenceNumber: input.referenceNumber,
        notes: input.notes,
        status: 'completed',
        currency: updated!.currency,
        idempotencyKey: input.idempotencyKey,
      },
    ],
    { session }
  ).then((docs) => docs[0]);

  await createLedgerEntry(payment, updated!, input.receivedByUserId, session);

  /* Denormalized display mirror: reception queue shows a paid badge.
     Maintained ONLY here — the canonical collection flow is the single writer. */
  if (updated!.appointment) {
    const { default: Appointment } = await import('../models/Appointment');
    await Appointment.updateOne(
      { _id: updated!.appointment },
      { $set: { isPaid: true, paidAt: new Date(), paymentMethod: input.method } },
      { session }
    );
  }

  return { payment, invoice: updated! };
}

/* ==================== CONTROLLED REVERSAL ====================
   History stays immutable: the original collection is flagged, never deleted,
   a compensating ledger entry is anchored uniquely on reversedPayment, and the
   invoice counters are restored by one guarded atomic pipeline update. */
export async function reverseCollection(input: ReverseCollectionInput): Promise<AppliedPayment> {
  const reason = String(input.reason || '').trim();
  if (reason.length < 3) {
    throw new AppError(400, 'سبب العكس مطلوب (3 أحرف على الأقل)', 'REVERSAL_REASON_REQUIRED');
  }

  const payment = await Payment.findById(input.paymentId);
  if (!payment) throw new AppError(404, 'الدفعة غير موجودة', 'PAYMENT_NOT_FOUND');

  /* Atomic guard flip completed→reversed — serializes double reversal races */
  const flipped = await Payment.updateOne(
    { _id: payment._id, status: 'completed' },
    {
      $set: {
        status: 'reversed',
        reversedAt: new Date(),
        reversedBy: input.actorUserId,
        reversalReason: reason.slice(0, 500),
      },
    }
  );
  if (flipped.matchedCount === 0) {
    throw new AppError(409, 'تم عكس هذه الدفعة مسبقاً أو تغيّرت حالتها للتو', 'PAYMENT_ALREADY_REVERSED');
  }

  /* Restore the invoice counters atomically — guarded so concurrent reversals
     of different payments stay consistent, and derived statuses are recomputed
     inside the same statement */
  const restore = [
    {
      $set: {
        amountPaid: { $round: [{ $subtract: ['$amountPaid', payment.amount] }, 2] },
        balance: { $round: [{ $add: ['$balance', payment.amount] }, 2] },
      },
    },
    {
      $set: {
        paymentStatus: {
          $switch: {
            branches: [
              { case: { $eq: ['$balance', 0] }, then: 'paid' },
              { case: { $lte: ['$amountPaid', 0] }, then: 'unpaid' },
            ],
            default: 'partial',
          },
        },
        status: {
          $switch: {
            branches: [
              { case: { $eq: ['$balance', 0] }, then: 'paid' },
              { case: { $lte: ['$amountPaid', 0] }, then: 'issued' },
            ],
            default: 'partially_paid',
          },
        },
      },
    },
  ];
  const invoice = await Invoice.findOneAndUpdate(
    { _id: payment.invoice, amountPaid: { $gte: payment.amount } },
    restore,
    { new: true }
  );
  if (!invoice) {
    /* Should be unreachable (cancel blocks invoices with money on them) —
       surface loudly rather than silently desyncing */
    throw new AppError(409, 'تعذّر عكس التحصيل على الفاتورة — حالة الفاتورة غير متسقة', 'INVOICE_STATE_CONFLICT');
  }

  /* Compensating ledger entry — anchored ONLY on reversedPayment (its own
     unique-sparse index). Reusing `payment` here would collide with the
     original collection entry's payment anchor. */
  await FinancialTransaction.findOneAndUpdate(
    { reversedPayment: payment._id },
    {
      type: 'collection_reversal',
      source: 'payment_reversal',
      amount: payment.amount,
      reversedPayment: payment._id,
      invoice: invoice._id,
      patient: payment.patient,
      transactionDate: new Date(),
      description: `عكس تحصيل ${payment.paymentNumber} للفاتورة ${invoice.invoiceNumber} — ${reason}`,
      createdBy: input.actorUserId,
    },
    { upsert: true }
  );

  /* Keep the reception display mirror honest after a correction */
  if (invoice.appointment && invoice.balance > 0) {
    const { default: Appointment } = await import('../models/Appointment');
    await Appointment.updateOne(
      { _id: invoice.appointment, isPaid: true },
      { $set: { isPaid: false }, $unset: { paidAt: 1 } }
    );
  }

  const fresh = await Payment.findById(payment._id);
  return { payment: fresh as IPaymentDocument, invoice };
}
