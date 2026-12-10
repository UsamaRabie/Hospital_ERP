import mongoose from 'mongoose';
import Account from '../models/Account';
import Appointment from '../models/Appointment';
import FinancialTransaction from '../models/FinancialTransaction';
import JournalEntry from '../models/JournalEntry';
import Service from '../models/Service';
import Visit from '../models/Visit';
import type { IInvoiceDocument } from '../models/Invoice';
import { round2 } from './billingMath';
import { createSystemJournal, postJournal, reverseJournal } from './accountingService';
import { logger } from '../utils/logger';

/* Revenue is recognised from invoices only, and net of tax: the tax a patient
   pays is a liability (2200 Tax Payable), not income. Two records are written
   for every issued invoice and they must always agree:

     1. FinancialTransaction{type:'revenue'} — the operational ledger that the
        dashboard, finance and analytics screens aggregate. Amount is the
        invoice net (subtotal - discount).
     2. A posted GL journal — debit 1200 Accounts Receivable for the invoice
        total, credit the revenue account of each service category for the net,
        credit 2200 Tax Payable for the tax. The trial balance and P&L read
        this one.

   Cash is a third, separate record: paymentService posts
   FinancialTransaction{type:'collection'} for the amount actually received. */

const AR_ACCOUNT_CODE = '1200';
const TAX_ACCOUNT_CODE = '2200';
const DEFAULT_REVENUE_ACCOUNT = '4100';

/* Service category -> revenue account in the chart of accounts. Procedures and
   anything uncategorised land in Consultation Revenue; pharmacy income is not
   invoiced through this path (dispensing posts its own entries). */
const REVENUE_ACCOUNT_BY_CATEGORY: Record<string, string> = {
  consultation: '4100',
  procedure: '4100',
  other: '4100',
  lab: '4200',
  imaging: '4300',
};

export function invoiceNetRevenue(invoice: IInvoiceDocument): number {
  return round2(invoice.subtotal - invoice.discount);
}

/* Idempotent: the partial unique index on {invoice} for type 'revenue' allows
   exactly one accrual row per invoice, so a retried issue never doubles it. */
export async function postInvoiceRevenue(
  invoice: IInvoiceDocument,
  actorId?: string
): Promise<void> {
  if (invoice.status === 'cancelled' || !invoice.invoiceNumber) return;

  let doctor: mongoose.Types.ObjectId | undefined;
  let department: mongoose.Types.ObjectId | undefined;
  let specialty: mongoose.Types.ObjectId | undefined;
  let branch: mongoose.Types.ObjectId | undefined;

  /* Attribution for the by-doctor / by-department / by-specialty report
     breakdowns. An invoice raised from an appointment carries all four; one
     raised from a visit carries the doctor; a walk-in invoice carries none. */
  if (invoice.appointment) {
    const appointment = await Appointment.findById(invoice.appointment).select(
      'doctor department specialty branch'
    );
    if (appointment) {
      doctor = appointment.doctor;
      department = appointment.department;
      specialty = appointment.specialty;
      branch = appointment.branch;
    }
  } else if (invoice.visit) {
    const visit = await Visit.findById(invoice.visit).select('doctor');
    if (visit) doctor = visit.doctor;
  }

  await FinancialTransaction.findOneAndUpdate(
    { invoice: invoice._id, type: 'revenue' },
    {
      $set: {
        type: 'revenue',
        source: 'invoice',
        amount: invoiceNetRevenue(invoice),
        invoice: invoice._id,
        patient: invoice.patient,
        appointment: invoice.appointment,
        doctor,
        department,
        specialty,
        branch,
        transactionDate: invoice.issuedAt || new Date(),
        description: `إيراد الفاتورة ${invoice.invoiceNumber}`,
        ...(actorId && mongoose.isValidObjectId(actorId)
          ? { createdBy: new mongoose.Types.ObjectId(actorId) }
          : {}),
      },
    },
    { upsert: true }
  );
}

/* Splits the invoice net across the revenue accounts of its service
   categories. The last line absorbs rounding so the credits always add up to
   the net exactly. */
async function revenueLinesByAccount(
  invoice: IInvoiceDocument,
  accountIdByCode: Map<string, string>
): Promise<Array<{ accountId: string; credit: number }>> {
  const items = invoice.items;
  const net = invoiceNetRevenue(invoice);

  const services = await Service.find({ _id: { $in: items.map((i) => i.service) } }).select(
    'category'
  );
  const categoryByService = new Map(services.map((s) => [String(s._id), String(s.category)]));

  const itemNets = items.map((item) => round2(item.total - item.tax));
  const itemNetSum = round2(itemNets.reduce((sum, n) => sum + n, 0));

  const amountByAccount = new Map<string, number>();
  let allocated = 0;

  items.forEach((item, index) => {
    const share =
      index === items.length - 1
        ? round2(net - allocated)
        : itemNetSum > 0
          ? round2((net * itemNets[index]) / itemNetSum)
          : 0;
    allocated = round2(allocated + share);

    const category = categoryByService.get(String(item.service)) || 'other';
    const code = REVENUE_ACCOUNT_BY_CATEGORY[category] || DEFAULT_REVENUE_ACCOUNT;
    const accountId = accountIdByCode.get(code);
    if (!accountId) return;
    amountByAccount.set(accountId, round2((amountByAccount.get(accountId) || 0) + share));
  });

  return [...amountByAccount.entries()]
    .filter(([, credit]) => credit > 0)
    .map(([accountId, credit]) => ({ accountId, credit }));
}

/* Posts the GL accrual for an issued invoice. Returns the journal id, or null
   when the chart of accounts is not set up yet — issuing an invoice must not
   fail because accounting was never seeded, but the gap is logged loudly. */
export async function postInvoiceJournal(
  invoice: IInvoiceDocument,
  actorId?: string
): Promise<string | null> {
  if (invoice.status === 'cancelled' || !invoice.invoiceNumber) return null;

  const net = invoiceNetRevenue(invoice);
  const tax = round2(invoice.tax || 0);
  if (net <= 0 && tax <= 0) return null;

  const codes = [
    AR_ACCOUNT_CODE,
    TAX_ACCOUNT_CODE,
    ...Object.values(REVENUE_ACCOUNT_BY_CATEGORY),
  ];
  const accounts = await Account.find({ code: { $in: codes } }).select('code');
  const accountIdByCode = new Map(accounts.map((a) => [String(a.code), String(a._id)]));

  const arAccount = accountIdByCode.get(AR_ACCOUNT_CODE);
  const taxAccount = accountIdByCode.get(TAX_ACCOUNT_CODE);
  if (!arAccount || (tax > 0 && !taxAccount)) {
    logger.warn(
      `invoice ${invoice.invoiceNumber}: GL accrual skipped, chart of accounts is missing ${!arAccount ? AR_ACCOUNT_CODE : TAX_ACCOUNT_CODE}`
    );
    return null;
  }

  const revenueLines = await revenueLinesByAccount(invoice, accountIdByCode);
  if (!revenueLines.length) {
    logger.warn(`invoice ${invoice.invoiceNumber}: GL accrual skipped, no revenue account matched`);
    return null;
  }

  const lines = [
    {
      accountId: arAccount,
      debit: invoice.total,
      credit: 0,
      description: `فاتورة ${invoice.invoiceNumber}`,
    },
    ...revenueLines.map((line) => ({
      accountId: line.accountId,
      debit: 0,
      credit: line.credit,
      description: `إيراد فاتورة ${invoice.invoiceNumber}`,
    })),
    ...(tax > 0 && taxAccount
      ? [
          {
            accountId: taxAccount,
            debit: 0,
            credit: tax,
            description: `ضريبة فاتورة ${invoice.invoiceNumber}`,
          },
        ]
      : []),
  ];

  const journal = await createSystemJournal({
    sourceType: 'invoice',
    sourceId: String(invoice._id),
    eventType: 'issue',
    description: `إيراد الفاتورة ${invoice.invoiceNumber}`,
    entryDate: invoice.issuedAt || new Date(),
    idempotencyKey: `invoice-issue:${String(invoice._id)}`,
    lines,
  });

  const postedBy = actorId || (invoice.updatedBy ? String(invoice.updatedBy) : '');
  if (journal.status === 'draft') {
    if (!postedBy) {
      logger.warn(`invoice ${invoice.invoiceNumber}: GL journal ${journal.journalNumber} left as draft, no actor to post it`);
      return String(journal._id);
    }
    await postJournal(String(journal._id), postedBy);
  }
  return String(journal._id);
}

/* Withdraws the invoice's accrual. The GL entry is reversed (never deleted),
   so the books keep a full audit trail; the operational revenue row is removed
   because a cancelled invoice can never be collected against. */
export async function withdrawInvoiceRevenue(
  invoice: IInvoiceDocument,
  reason: string,
  actorId?: string
): Promise<void> {
  const journal = await JournalEntry.findOne({
    sourceType: 'invoice',
    sourceId: invoice._id,
    eventType: 'issue',
  });

  if (journal) {
    if (journal.status === 'posted' && actorId) {
      await reverseJournal(String(journal._id), reason, actorId);
    } else if (journal.status === 'draft') {
      await JournalEntry.deleteOne({ _id: journal._id, status: 'draft' });
    }
  }

  await FinancialTransaction.deleteOne({ invoice: invoice._id, type: 'revenue' });
}
