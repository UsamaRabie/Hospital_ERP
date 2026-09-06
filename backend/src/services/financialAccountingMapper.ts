import mongoose from 'mongoose';
import Account from '../models/Account';
import { createSystemJournal } from './accountingService';
import { round2 } from './billingMath';

/* ═══════════════════════════════════════════════════════════════
   SOURCE EVENT → JOURNAL ENTRY MAPPER
   
   Maps authoritative business events to double-entry journal
   entries. Each mapping is idempotent via sourceType+sourceId+eventType.
   
   IMPORTANT: This layer does NOT invent accounting events.
   It only maps events that already exist in the domain models.
   ═══════════════════════════════════════════════════════════════ */

interface AccountCodeMap {
  accountsReceivable: string;
  insuranceReceivable: string;
  cash: string;
  bank: string;
  inventory: string;
  accountsPayable: string;
  consultationRevenue: string;
  labRevenue: string;
  radiologyRevenue: string;
  pharmacyRevenue: string;
  medicationPurchases: string;
  prepaidExpenses?: string;
  salariesExpense?: string;
}

let cachedAccountMap: AccountCodeMap | null = null;

async function getAccountMap(): Promise<AccountCodeMap> {
  if (cachedAccountMap) return cachedAccountMap;

  // Find accounts by type — do NOT hardcode numeric codes
  const accounts = await Account.find({ isActive: true }).lean();
  const byType = new Map<string, typeof accounts>();
  for (const acc of accounts) {
    const key = acc.type;
    if (!byType.has(key)) byType.set(key, []);
    byType.get(key)!.push(acc);
  }

  // Find specific accounts by pattern matching on code prefix + type
  const findAccount = (type: string, codePattern: string): string => {
    const acc = accounts.find((a) => a.type === type && a.code.startsWith(codePattern));
    if (!acc) throw new Error(`Account not found: type=${type}, code starts with ${codePattern}`);
    return String(acc._id);
  };

  const findAccountOptional = (type: string, codePattern: string): string | undefined => {
    const acc = accounts.find((a) => a.type === type && a.code.startsWith(codePattern));
    return acc ? String(acc._id) : undefined;
  };

  cachedAccountMap = {
    accountsReceivable: findAccount('asset', '120'),
    insuranceReceivable: findAccount('asset', '121'),
    cash: findAccount('asset', '110'),
    bank: findAccount('asset', '112'),
    inventory: findAccount('asset', '130'),
    accountsPayable: findAccount('liability', '210'),
    consultationRevenue: findAccount('revenue', '410'),
    labRevenue: findAccount('revenue', '420'),
    radiologyRevenue: findAccount('revenue', '430'),
    pharmacyRevenue: findAccount('revenue', '440'),
    medicationPurchases: findAccount('expense', '510'),
    prepaidExpenses: findAccountOptional('asset', '140'),
    salariesExpense: findAccountOptional('expense', '520'),
  };

  return cachedAccountMap;
}

export function resetAccountMapCache(): void {
  cachedAccountMap = null;
}

/* ═══════════════════════════════════════════════════════════════
   A. Invoice Issued
   Dr Accounts Receivable  |  Cr Revenue
   ═══════════════════════════════════════════════════════════════ */
export async function mapInvoiceIssued(invoice: {
  _id: string;
  total: number;
  insuranceCoveredAmount?: number;
  patientResponsibility?: number;
  items: Array<{ serviceCode: string; total: number }>;
  patientId: string;
}) {
  const map = await getAccountMap();
  const totalAmount = round2(invoice.total);
  const insuranceAmount = round2(invoice.insuranceCoveredAmount || 0);
  const patientAmount = round2(invoice.patientResponsibility || totalAmount);

  const lines: Array<{ accountId: string; debit: number; credit: number; description: string }> = [];

  // Patient receivable
  if (patientAmount > 0) {
    lines.push({
      accountId: map.accountsReceivable,
      debit: patientAmount,
      credit: 0,
      description: `مدين مريض - فاتورة ${invoice._id}`,
    });
  }

  // Insurance receivable
  if (insuranceAmount > 0) {
    lines.push({
      accountId: map.insuranceReceivable,
      debit: insuranceAmount,
      credit: 0,
      description: `مدين تأمين - فاتورة ${invoice._id}`,
    });
  }

  // Revenue (determine category from items)
  const hasLab = invoice.items.some((i) => i.serviceCode.startsWith('LAB'));
  const hasRad = invoice.items.some((i) => i.serviceCode.startsWith('RAD'));
  const hasPharma = invoice.items.some((i) => i.serviceCode.startsWith('MED'));

  if (hasLab) {
    lines.push({ accountId: map.labRevenue, debit: 0, credit: totalAmount, description: `إيراد مختبر - فاتورة ${invoice._id}` });
  } else if (hasRad) {
    lines.push({ accountId: map.radiologyRevenue, debit: 0, credit: totalAmount, description: `إيراد أشعة - فاتورة ${invoice._id}` });
  } else if (hasPharma) {
    lines.push({ accountId: map.pharmacyRevenue, debit: 0, credit: totalAmount, description: `إيراد صيدلانية - فاتورة ${invoice._id}` });
  } else {
    lines.push({ accountId: map.consultationRevenue, debit: 0, credit: totalAmount, description: `إيراد استشارة - فاتورة ${invoice._id}` });
  }

  return createSystemJournal({
    sourceType: 'invoice',
    sourceId: invoice._id,
    eventType: 'issued',
    description: `فاتورة صادرة ${invoice._id}`,
    lines,
    idempotencyKey: `invoice:${invoice._id}:issued`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   B. Patient Payment
   Dr Cash / Bank  |  Cr Accounts Receivable
   ═══════════════════════════════════════════════════════════════ */
export async function mapPaymentCollected(payment: {
  _id: string;
  amount: number;
  method: string;
  invoiceId: string;
  patientId: string;
}) {
  const map = await getAccountMap();
  const amount = round2(payment.amount);
  const isCardTransfer = payment.method === 'bank_transfer' || payment.method === 'card';

  const lines = [
    {
      accountId: isCardTransfer ? map.bank : map.cash,
      debit: amount,
      credit: 0,
      description: `تحصيل ${payment.method === 'cash' ? 'نقدي' : payment.method === 'card' ? 'بطاقة' : 'تحويل بنكي'} - فاتورة ${payment.invoiceId}`,
    },
    {
      accountId: map.accountsReceivable,
      debit: 0,
      credit: amount,
      description: `خصم مدين مريض - سند قبض ${payment._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'payment',
    sourceId: payment._id,
    eventType: 'collected',
    description: `تحصيل سند قبض ${payment._id}`,
    lines,
    idempotencyKey: `payment:${payment._id}:collected`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   C. Payment Reversal
   Dr Accounts Receivable  |  Cr Cash / Bank
   ═══════════════════════════════════════════════════════════════ */
export async function mapPaymentReversal(reversal: {
  _id: string;
  originalPaymentId: string;
  amount: number;
  method: string;
  invoiceId: string;
}) {
  const map = await getAccountMap();
  const amount = round2(reversal.amount);
  const isCardTransfer = reversal.method === 'bank_transfer' || reversal.method === 'card';

  const lines = [
    {
      accountId: map.accountsReceivable,
      debit: amount,
      credit: 0,
      description: `استرداد مدين مريض - إلغاء سند قبض ${reversal.originalPaymentId}`,
    },
    {
      accountId: isCardTransfer ? map.bank : map.cash,
      debit: 0,
      credit: amount,
      description: `خصم ${reversal.method === 'cash' ? 'نقدي' : 'بنكي'} - إلغاء سند قبض ${reversal.originalPaymentId}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'payment_reversal',
    sourceId: reversal._id,
    eventType: 'reversed',
    description: `إلغاء سند قبض ${reversal.originalPaymentId}`,
    lines,
    idempotencyKey: `payment_reversal:${reversal._id}:reversed`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   D. Goods Receipt (Inventory Purchase)
   Dr Inventory  |  Cr Accounts Payable
   ═══════════════════════════════════════════════════════════════ */
export async function mapGoodsReceipt(receipt: {
  _id: string;
  totalAmount: number;
  supplierId: string;
  items: Array<{ description: string; total: number }>;
}) {
  const map = await getAccountMap();
  const amount = round2(receipt.totalAmount);

  const lines = [
    {
      accountId: map.inventory,
      debit: amount,
      credit: 0,
      description: `إضافة مخزون - سند استلام ${receipt._id}`,
    },
    {
      accountId: map.accountsPayable,
      debit: 0,
      credit: amount,
      description: `دفعات مستحقة للمورد - سند استلام ${receipt._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'goods_receipt',
    sourceId: receipt._id,
    eventType: 'posted',
    description: `سند استلام بضاعة ${receipt._id}`,
    lines,
    idempotencyKey: `goods_receipt:${receipt._id}:posted`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   E. Insurance Approved Receivable
   Dr Insurance Receivable  |  Cr Revenue
   (Patient responsibility remains in invoice mapping)
   ═══════════════════════════════════════════════════════════════ */
export async function mapInsuranceApproval(claim: {
  _id: string;
  approvedAmount: number;
  policyId: string;
  patientId: string;
}) {
  const map = await getAccountMap();
  const amount = round2(claim.approvedAmount);
  if (amount <= 0) return null;

  const lines = [
    {
      accountId: map.insuranceReceivable,
      debit: amount,
      credit: 0,
      description: `مدين تأمين - مطالبة ${claim._id}`,
    },
    {
      accountId: map.consultationRevenue,
      debit: 0,
      credit: amount,
      description: `إيراد مطالبة تأمين - مطالبة ${claim._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'insurance',
    sourceId: claim._id,
    eventType: 'approved',
    description: `اعتماد مطالبة تأمين ${claim._id}`,
    lines,
    idempotencyKey: `insurance:${claim._id}:approved`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   F. Supplier Settlement (if payment is supported)
   Dr Accounts Payable  |  Cr Cash / Bank
   ═══════════════════════════════════════════════════════════════ */
export async function mapSupplierSettlement(settlement: {
  _id: string;
  amount: number;
  supplierId: string;
  method: string;
}) {
  const map = await getAccountMap();
  const amount = round2(settlement.amount);
  const isCardTransfer = settlement.method === 'bank_transfer' || settlement.method === 'card';

  const lines = [
    {
      accountId: map.accountsPayable,
      debit: amount,
      credit: 0,
      description: `سداد دفعات مستحقة - ${settlement._id}`,
    },
    {
      accountId: isCardTransfer ? map.bank : map.cash,
      debit: 0,
      credit: amount,
      description: `صرف ${settlement.method === 'cash' ? 'نقدي' : 'بنكي'} - سداد مورد ${settlement._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'supplier_settlement',
    sourceId: settlement._id,
    eventType: 'settled',
    description: `سداد مورد ${settlement._id}`,
    lines,
    idempotencyKey: `supplier_settlement:${settlement._id}:settled`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   G. Cash Deposit Confirmation
   Dr Bank  |  Cr Cash
   ═══════════════════════════════════════════════════════════════ */
export async function mapCashDeposit(deposit: {
  _id: string;
  amount: number;
  treasuryAccountType: string;
}) {
  const map = await getAccountMap();
  const amount = round2(deposit.amount);

  const lines = [
    {
      accountId: map.bank,
      debit: amount,
      credit: 0,
      description: `إيداع نقدي في الحساب البنكي - ${deposit._id}`,
    },
    {
      accountId: map.cash,
      debit: 0,
      credit: amount,
      description: `خصم نقدي - إيداع ${deposit._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'cash_deposit',
    sourceId: deposit._id,
    eventType: 'confirmed',
    description: `إيداع نقدي ${deposit._id}`,
    lines,
    idempotencyKey: `cash_deposit:${deposit._id}:confirmed`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   H. Treasury Transfer (between accounts)
   Dr Target Account  |  Cr Source Account
   ═══════════════════════════════════════════════════════════════ */
export async function mapTreasuryTransfer(transfer: {
  _id: string;
  amount: number;
  fromAccountType: string;
  toAccountType: string;
}) {
  const map = await getAccountMap();
  const amount = round2(transfer.amount);

  const lines = [
    {
      accountId: map.bank,
      debit: amount,
      credit: 0,
      description: `تحويل خزني - استلام ${transfer._id}`,
    },
    {
      accountId: map.cash,
      debit: 0,
      credit: amount,
      description: `تحويل خزني - إرسال ${transfer._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'treasury_transfer',
    sourceId: transfer._id,
    eventType: 'completed',
    description: `تحويل خزني ${transfer._id}`,
    lines,
    idempotencyKey: `treasury_transfer:${transfer._id}:completed`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   I. Expense Accrual
   Dr Expense Category  |  Cr Accounts Payable
   ═══════════════════════════════════════════════════════════════ */
export async function mapExpenseAccrual(expense: {
  _id: string;
  totalAmount: number;
  category: string;
  departmentId?: string;
}) {
  const map = await getAccountMap();
  const amount = round2(expense.totalAmount);

  const expenseAccountId = map.salariesExpense || map.medicationPurchases;

  const lines = [
    {
      accountId: expenseAccountId,
      debit: amount,
      credit: 0,
      description: `مصروف ${expense.category} - ${expense._id}`,
    },
    {
      accountId: map.accountsPayable,
      debit: 0,
      credit: amount,
      description: `دفعات مستحقة - مصروف ${expense._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'expense',
    sourceId: expense._id,
    eventType: 'accrued',
    description: `تسجيل مصروف ${expense._id}`,
    lines,
    idempotencyKey: `expense:${expense._id}:accrued`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   J. Expense Payment
   Dr Accounts Payable  |  Cr Cash / Bank
   ═══════════════════════════════════════════════════════════════ */
export async function mapExpensePayment(expense: {
  _id: string;
  totalAmount: number;
  paymentMethod: string;
}) {
  const map = await getAccountMap();
  const amount = round2(expense.totalAmount);
  const isCardTransfer = expense.paymentMethod === 'bank_transfer' || expense.paymentMethod === 'card';

  const lines = [
    {
      accountId: map.accountsPayable,
      debit: amount,
      credit: 0,
      description: `خصم دفعات مستحقة - دفع مصروف ${expense._id}`,
    },
    {
      accountId: isCardTransfer ? map.bank : map.cash,
      debit: 0,
      credit: amount,
      description: `دفع ${expense.paymentMethod === 'cash' ? 'نقدي' : 'بنكي'} - مصروف ${expense._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'expense_payment',
    sourceId: expense._id,
    eventType: 'paid',
    description: `دفع مصروف ${expense._id}`,
    lines,
    idempotencyKey: `expense_payment:${expense._id}:paid`,
  });
}

/* ═══════════════════════════════════════════════════════════════
   K. Supplier Settlement Reversal
   Dr Cash / Bank  |  Cr Accounts Payable
   ═══════════════════════════════════════════════════════════════ */
export async function mapSupplierSettlementReversal(settlement: {
  _id: string;
  amount: number;
  paymentMethod: string;
}) {
  const map = await getAccountMap();
  const amount = round2(settlement.amount);
  const isCardTransfer = settlement.paymentMethod === 'bank_transfer' || settlement.paymentMethod === 'card';

  const lines = [
    {
      accountId: isCardTransfer ? map.bank : map.cash,
      debit: amount,
      credit: 0,
      description: `استرداد ${settlement.paymentMethod === 'cash' ? 'نقدي' : 'بنكي'} - إلغاء سداد ${settlement._id}`,
    },
    {
      accountId: map.accountsPayable,
      debit: 0,
      credit: amount,
      description: `إعادة دفعات مستحقة - إلغاء سداد ${settlement._id}`,
    },
  ];

  return createSystemJournal({
    sourceType: 'supplier_settlement',
    sourceId: settlement._id,
    eventType: 'reversed',
    description: `إلغاء سداد مورد ${settlement._id}`,
    lines,
    idempotencyKey: `supplier_settlement:${settlement._id}:reversed`,
  });
}
