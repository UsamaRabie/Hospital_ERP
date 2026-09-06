import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Patient from '../../models/Patient';
import Service from '../../models/Service';
import Invoice, { IInvoiceDocument } from '../../models/Invoice';
import Payment from '../../models/Payment';
import FinancialTransaction from '../../models/FinancialTransaction';

import { AppError, createInvoice, assignInvoiceNumber, issueInvoice } from '../invoiceService';
import { recordPayment, reverseCollection } from '../paymentService';

/* DB-backed unit tests for the collection/reversal core.
   Runs against a SCRATCH local database — doctors-zone is never touched. */
const TEST_URI = 'mongodb://localhost:27017/dz-financial-test';

let accountantId = '';
let patientId = '';
let serviceId = '';

async function mkIssuedInvoice(): Promise<IInvoiceDocument> {
  const inv = await createInvoice({
    patientId,
    items: [{ serviceId, quantity: 1 }],
    notes: 'financial-test',
    actorId: accountantId,
  });
  await assignInvoiceNumber(inv);
  return issueInvoice(String(inv._id), accountantId);
}

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    Invoice.syncIndexes(),
    Payment.syncIndexes(),
    FinancialTransaction.syncIndexes(),
  ]);

  const acc = await User.create({
    name: 'محاسب اختبار',
    email: 'fin-acc@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'accountant',
  });
  accountantId = String(acc._id);

  const pUser = await User.create({
    name: 'مريض اختبار',
    email: 'fin-patient@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'patient',
  });
  const patient = await Patient.create({ user: String(pUser._id), source: 'reception' });
  patientId = String(patient._id);

  const svc = await Service.create({
    code: `FINTEST-${Date.now()}`,
    name: 'خدمة مالية اختبارية',
    category: 'consultation',
    defaultPrice: 1000,
  });
  serviceId = String(svc._id);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe('recordPayment', () => {
  it('rejects non-positive amounts with a stable code', async () => {
    const inv = await mkIssuedInvoice();
    await expect(
      recordPayment({ invoiceId: String(inv._id), amount: 0, method: 'cash', receivedByUserId: accountantId })
    ).rejects.toMatchObject({ code: 'INVALID_AMOUNT', statusCode: 400 });
  });

  it('refuses collections on a draft invoice', async () => {
    const draft = await createInvoice({
      patientId,
      items: [{ serviceId, quantity: 1 }],
      actorId: accountantId,
    });
    await expect(
      recordPayment({ invoiceId: String(draft._id), amount: 100, method: 'cash', receivedByUserId: accountantId })
    ).rejects.toMatchObject({ code: 'INVOICE_NOT_ISSUED' });
  });

  it('records a partial collection with a receipt number and a ledger entry', async () => {
    const inv = await mkIssuedInvoice();
    const { payment, invoice } = await recordPayment({
      invoiceId: String(inv._id),
      amount: 400,
      method: 'cash',
      receivedByUserId: accountantId,
      idempotencyKey: 'ut-partial-1',
    });
    expect(invoice.status).toBe('partially_paid');
    expect(invoice.amountPaid).toBe(400);
    expect(invoice.balance).toBe(600);
    expect(payment.status).toBe('completed');
    expect(payment.receiptNumber).toMatch(/^RCPT-\d{4}-\d{6}$/);

    const ledger = await FinancialTransaction.findOne({ payment: payment._id });
    expect(ledger).toBeTruthy();
    expect(ledger!.type).toBe('collection');
    expect(ledger!.amount).toBe(400);
  });

  it('replays the original collection for a repeated idempotency key', async () => {
    const inv = await mkIssuedInvoice();
    const first = await recordPayment({
      invoiceId: String(inv._id),
      amount: 300,
      method: 'card',
      receivedByUserId: accountantId,
      idempotencyKey: 'ut-replay-x',
    });
    const again = await recordPayment({
      invoiceId: String(inv._id),
      amount: 300,
      method: 'card',
      receivedByUserId: accountantId,
      idempotencyKey: 'ut-replay-x',
    });
    expect(String(again.payment._id)).toBe(String(first.payment._id));
    expect(await Payment.countDocuments({ invoice: inv._id })).toBe(1);
    expect(await FinancialTransaction.countDocuments({ payment: first.payment._id })).toBe(1);
  });

  it('blocks over-collection and reports the remaining balance', async () => {
    const inv = await mkIssuedInvoice();
    try {
      await recordPayment({ invoiceId: String(inv._id), amount: 5000, method: 'cash', receivedByUserId: accountantId });
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).code).toBe('COLLECTION_EXCEEDS_BALANCE');
    }
    const fresh = await Invoice.findById(inv._id);
    expect(fresh!.balance).toBe(1000);
  });

  it('settles an invoice fully and derives paid status', async () => {
    const inv = await mkIssuedInvoice();
    const { invoice } = await recordPayment({
      invoiceId: String(inv._id),
      amount: 1000,
      method: 'bank_transfer',
      receivedByUserId: accountantId,
    });
    expect(invoice.status).toBe('paid');
    expect(invoice.paymentStatus).toBe('paid');
    expect(invoice.balance).toBe(0);
  });

  it('refuses further collections on a paid invoice', async () => {
    const inv = await mkIssuedInvoice();
    await recordPayment({ invoiceId: String(inv._id), amount: 1000, method: 'cash', receivedByUserId: accountantId });
    await expect(
      recordPayment({ invoiceId: String(inv._id), amount: 1, method: 'cash', receivedByUserId: accountantId })
    ).rejects.toMatchObject({ code: 'INVOICE_ALREADY_PAID' });
  });

  it('keeps receipt numbers unique across collections', async () => {
    const inv = await mkIssuedInvoice();
    const a = await recordPayment({ invoiceId: String(inv._id), amount: 200, method: 'cash', receivedByUserId: accountantId });
    const b = await recordPayment({ invoiceId: String(inv._id), amount: 300, method: 'cash', receivedByUserId: accountantId });
    expect(a.payment.receiptNumber).not.toBe(b.payment.receiptNumber);
  });
});

describe('reverseCollection', () => {
  it('restores the invoice when the only payment of a paid invoice is reversed', async () => {
    const inv = await mkIssuedInvoice();
    const { payment } = await recordPayment({
      invoiceId: String(inv._id),
      amount: 1000,
      method: 'card',
      receivedByUserId: accountantId,
    });

    const { payment: rev, invoice: restored } = await reverseCollection({
      paymentId: String(payment._id),
      reason: 'خطأ في تسجيل المبلغ',
      actorUserId: accountantId,
    });

    expect(rev.status).toBe('reversed');
    expect(restored.amountPaid).toBe(0);
    expect(restored.balance).toBe(1000);
    expect(restored.status).toBe('issued');
    expect(restored.paymentStatus).toBe('unpaid');

    /* The original record still exists — history immutable */
    expect(await Payment.countDocuments({ _id: payment._id })).toBe(1);

    /* Compensating ledger entry anchored on reversedPayment */
    const comp = await FinancialTransaction.findOne({ reversedPayment: payment._id });
    expect(comp).toBeTruthy();
    expect(comp!.type).toBe('collection_reversal');
    expect(comp!.source).toBe('payment_reversal');
    expect(comp!.amount).toBe(1000);

    /* The invoice becomes collectible again */
    const again = await recordPayment({
      invoiceId: String(inv._id),
      amount: 1000,
      method: 'cash',
      receivedByUserId: accountantId,
    });
    expect(again.invoice.status).toBe('paid');
  });

  it('downgrades to partially_paid when only one of several payments is reversed', async () => {
    const inv = await mkIssuedInvoice();
    const p1 = await recordPayment({ invoiceId: String(inv._id), amount: 600, method: 'cash', receivedByUserId: accountantId });
    await recordPayment({ invoiceId: String(inv._id), amount: 400, method: 'cash', receivedByUserId: accountantId });

    const { invoice } = await reverseCollection({
      paymentId: String(p1.payment._id),
      reason: 'تحصيل مكرر بالخطأ',
      actorUserId: accountantId,
    });
    expect(invoice.amountPaid).toBe(400);
    expect(invoice.balance).toBe(600);
    expect(invoice.status).toBe('partially_paid');
    expect(invoice.paymentStatus).toBe('partial');
  });

  it('is double-reversal safe', async () => {
    const inv = await mkIssuedInvoice();
    const { payment } = await recordPayment({ invoiceId: String(inv._id), amount: 150, method: 'cash', receivedByUserId: accountantId });
    await reverseCollection({ paymentId: String(payment._id), reason: 'سبب أول', actorUserId: accountantId });
    await expect(
      reverseCollection({ paymentId: String(payment._id), reason: 'سبب ثان', actorUserId: accountantId })
    ).rejects.toMatchObject({ code: 'PAYMENT_ALREADY_REVERSED', statusCode: 409 });

    /* Exactly one compensating entry despite two attempts */
    expect(await FinancialTransaction.countDocuments({ reversedPayment: payment._id })).toBe(1);
  });

  it('requires a meaningful reason', async () => {
    const inv = await mkIssuedInvoice();
    const { payment } = await recordPayment({ invoiceId: String(inv._id), amount: 50, method: 'cash', receivedByUserId: accountantId });
    await expect(
      reverseCollection({ paymentId: String(payment._id), reason: '  ', actorUserId: accountantId })
    ).rejects.toMatchObject({ code: 'REVERSAL_REASON_REQUIRED' });
  });

  it('404s on unknown payment ids', async () => {
    await expect(
      reverseCollection({ paymentId: new mongoose.Types.ObjectId().toString(), reason: 'غير موجود', actorUserId: accountantId })
    ).rejects.toMatchObject({ code: 'PAYMENT_NOT_FOUND', statusCode: 404 });
  });

  it('lets a cancelled invoice reject collections after its payment was reversed', async () => {
    const inv = await mkIssuedInvoice();
    const { payment } = await recordPayment({ invoiceId: String(inv._id), amount: 700, method: 'other', receivedByUserId: accountantId });
    await reverseCollection({ paymentId: String(payment._id), reason: 'قبل الإلغاء', actorUserId: accountantId });
    await issueInvoice(String(inv._id), accountantId).catch(() => undefined); // already issued

    const { cancelInvoice } = await import('../invoiceService');
    await cancelInvoice(String(inv._id), 'إلغاء بعد عكس التحصيل', accountantId);

    await expect(
      recordPayment({ invoiceId: String(inv._id), amount: 100, method: 'cash', receivedByUserId: accountantId })
    ).rejects.toMatchObject({ code: 'INVOICE_CANCELLED' });
  });
});

