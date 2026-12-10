import mongoose from 'mongoose';
import Account, { IAccountDocument, AccountType } from '../models/Account';
import JournalEntry, { IJournalEntryDocument, IJournalLine, JournalStatus, SourceType } from '../models/JournalEntry';
import AccountingPeriod, { IAccountingPeriodDocument } from '../models/AccountingPeriod';
import { nextJournalNumber } from './counterService';
import { AppError } from './invoiceService';
import { round2 } from './billingMath';
import { escapeRegexSafe } from '../utils/helpers';

/* ═══════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════ */

function paginationMeta(total: number, page: number, limit: number) {
  return { total, page, limit, pages: Math.ceil(total / limit) };
}

/* ═══════════════════════════════════════════════════════════════
   ACCOUNT CRUD
   ═══════════════════════════════════════════════════════════════ */

export async function createAccount(input: {
  code: string;
  name: string;
  nameAr: string;
  type: AccountType;
  parentId?: string;
  normalBalance: 'debit' | 'credit';
  isSystemAccount?: boolean;
  description?: string;
}): Promise<IAccountDocument> {
  const dup = await Account.findOne({ code: input.code });
  if (dup) throw new AppError(409, 'رمز الحساب مسجل مسبقاً', 'ACCOUNT_CODE_EXISTS');

  let level = 0;
  if (input.parentId) {
    const parent = await Account.findById(input.parentId);
    if (!parent) throw new AppError(404, 'الحساب الأب غير موجود', 'ACCOUNT_PARENT_INVALID');
    level = parent.level + 1;
    if (level > 5) throw new AppError(400, 'الحد الأقصى لعمق التسلسل 5 مستويات', 'ACCOUNT_PARENT_INVALID');
  }

  // Validate circular reference
  if (input.parentId) {
    let currentParentId = input.parentId;
    const visited = new Set<string>();
    while (currentParentId) {
      if (visited.has(currentParentId)) {
        throw new AppError(400, 'الرجاء التحقق من الهيكل الهرمي - وجود حلقة دائرية', 'ACCOUNT_PARENT_INVALID');
      }
      visited.add(currentParentId);
      const parentDoc = await Account.findById(currentParentId).select('parent');
      currentParentId = parentDoc?.parent ? String(parentDoc.parent) : '';
    }
  }

  // Validate normal balance matches account type
  const expectedBalance = (input.type === 'asset' || input.type === 'expense') ? 'debit' : 'credit';
  if (input.normalBalance !== expectedBalance) {
    throw new AppError(400, `الرصيد الطبيعي لهذا النوع من الحسابات يجب أن يكون ${expectedBalance}`, 'ACCOUNT_PARENT_INVALID');
  }

  const account = await Account.create({
    code: input.code,
    name: input.name,
    nameAr: input.nameAr,
    type: input.type,
    parent: input.parentId || undefined,
    level,
    normalBalance: input.normalBalance,
    isSystemAccount: input.isSystemAccount || false,
    description: input.description,
  });

  return account;
}

export async function listAccounts(filters: {
  type?: AccountType;
  isActive?: boolean;
  search?: string;
  parentId?: string;
  page?: number;
  limit?: number;
}) {
  const { type, isActive, search, parentId, page = 1, limit = 100 } = filters;
  const match: Record<string, any> = {};
  if (type) match.type = type;
  if (isActive !== undefined) match.isActive = isActive;
  if (parentId) match.parent = parentId;
  if (search) {
    const safe = escapeRegexSafe(String(search).slice(0, 120));
    match.$or = [
      { name: { $regex: safe, $options: 'i' } },
      { nameAr: { $regex: safe, $options: 'i' } },
      { code: { $regex: safe, $options: 'i' } },
    ];
  }
  const skip = (page - 1) * limit;
  const [data, total] = await Promise.all([
    Account.find(match).sort({ code: 1 }).skip(skip).limit(limit).lean(),
    Account.countDocuments(match),
  ]);
  return { data, pagination: paginationMeta(total, page, limit) };
}

export async function getAccount(id: string): Promise<IAccountDocument> {
  const account = await Account.findById(id);
  if (!account) throw new AppError(404, 'الحساب غير موجود', 'ACCOUNT_NOT_FOUND');
  return account;
}

export async function getAccountByCode(code: string): Promise<IAccountDocument> {
  const account = await Account.findOne({ code });
  if (!account) throw new AppError(404, 'الحساب غير موجود', 'ACCOUNT_NOT_FOUND');
  return account;
}

export async function updateAccount(id: string, update: Partial<{
  name: string;
  nameAr: string;
  description: string;
  isActive: boolean;
}>): Promise<IAccountDocument> {
  const account = await Account.findById(id);
  if (!account) throw new AppError(404, 'الحساب غير موجود', 'ACCOUNT_NOT_FOUND');

  if (update.name !== undefined) account.name = update.name;
  if (update.nameAr !== undefined) account.nameAr = update.nameAr;
  if (update.description !== undefined) account.description = update.description;
  if (update.isActive !== undefined) {
    if (account.isSystemAccount && !update.isActive) {
      throw new AppError(400, 'لا يمكن تعطيل الحسابات النظامية', 'ACCOUNT_INACTIVE');
    }
    account.isActive = update.isActive;
  }

  await account.save();
  return account;
}

export async function toggleAccountActive(id: string, isActive: boolean): Promise<IAccountDocument> {
  const account = await Account.findById(id);
  if (!account) throw new AppError(404, 'الحساب غير موجود', 'ACCOUNT_NOT_FOUND');
  if (account.isSystemAccount && !isActive) {
    throw new AppError(400, 'لا يمكن تعطيل الحسابات النظامية', 'ACCOUNT_INACTIVE');
  }
  account.isActive = isActive;
  await account.save();
  return account;
}

export async function getAccountHierarchy(): Promise<IAccountDocument[]> {
  return Account.find({ isActive: true }).sort({ code: 1 }).lean() as unknown as IAccountDocument[];
}

export async function getAccountChildren(id: string): Promise<IAccountDocument[]> {
  return Account.find({ parent: id, isActive: true }).sort({ code: 1 }).lean() as unknown as IAccountDocument[];
}

/* ═══════════════════════════════════════════════════════════════
   JOURNAL ENTRIES
   ═══════════════════════════════════════════════════════════════ */

export async function createJournal(input: {
  entryDate?: Date;
  description: string;
  sourceType?: SourceType;
  sourceId?: string;
  eventType?: string;
  lines: Array<{
    accountId: string;
    debit?: number;
    credit?: number;
    description?: string;
    reference?: string;
    costCenter?: string;
    patientId?: string;
    invoiceId?: string;
    paymentId?: string;
    goodsReceiptId?: string;
    insuranceClaimId?: string;
  }>;
  idempotencyKey?: string;
}): Promise<IJournalEntryDocument> {
  // Idempotency check
  if (input.idempotencyKey) {
    const existing = await JournalEntry.findOne({ idempotencyKey: input.idempotencyKey });
    if (existing) return existing;
  }

  // Source anchor check
  if (input.sourceType && input.sourceId && input.eventType) {
    const existingSource = await JournalEntry.findOne({
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      eventType: input.eventType,
    });
    if (existingSource) return existingSource;
  }

  if (!input.lines.length || input.lines.length < 2) {
    throw new AppError(400, 'القيد اليومي يجب أن يحتوي على سطرين على الأقل', 'JOURNAL_INVALID_LINE');
  }

  // Validate all accounts exist
  const accountIds = [...new Set(input.lines.map((l) => l.accountId))];
  const accounts = await Account.find({ _id: { $in: accountIds } });
  if (accounts.length !== accountIds.length) {
    throw new AppError(400, 'أحد الحسابات غير موجودة', 'ACCOUNT_NOT_FOUND');
  }

  for (const account of accounts) {
    if (!account.isActive) {
      throw new AppError(400, `الحساب ${account.nameAr} غير نشط`, 'ACCOUNT_INACTIVE');
    }
  }

  // Validate lines
  let totalDebit = 0;
  let totalCredit = 0;
  const processedLines: IJournalLine[] = [];

  for (const line of input.lines) {
    const debit = round2(line.debit || 0);
    const credit = round2(line.credit || 0);

    if (debit < 0 || credit < 0) {
      throw new AppError(400, 'المبالغ لا يمكن أن تكون سالبة', 'JOURNAL_INVALID_LINE');
    }
    if (debit === 0 && credit === 0) {
      throw new AppError(400, 'يجب أن يكون لكل سطر مبلغ مدين أو دائن', 'JOURNAL_INVALID_LINE');
    }
    if (debit > 0 && credit > 0) {
      throw new AppError(400, 'لا يمكن أن يكون السطر مديناً ودائناً في نفس الوقت', 'JOURNAL_INVALID_LINE');
    }

    totalDebit += debit;
    totalCredit += credit;

    processedLines.push({
      account: line.accountId as any,
      debit,
      credit,
      description: line.description,
      reference: line.reference,
      costCenter: line.costCenter,
      patient: line.patientId as any,
      invoice: line.invoiceId as any,
      payment: line.paymentId as any,
      goodsReceipt: line.goodsReceiptId as any,
      insuranceClaim: line.insuranceClaimId as any,
    } as IJournalLine);
  }

  totalDebit = round2(totalDebit);
  totalCredit = round2(totalCredit);

  const journalNumber = await nextJournalNumber();

  const journal = await JournalEntry.create({
    journalNumber,
    entryDate: input.entryDate || new Date(),
    description: input.description,
    sourceType: input.sourceType,
    sourceId: input.sourceId ? new mongoose.Types.ObjectId(input.sourceId) : undefined,
    eventType: input.eventType,
    status: 'draft',
    totalDebit,
    totalCredit,
    lines: processedLines,
    idempotencyKey: input.idempotencyKey,
  });

  return journal;
}

export async function addJournalLine(journalId: string, line: {
  accountId: string;
  debit?: number;
  credit?: number;
  description?: string;
  reference?: string;
}): Promise<IJournalEntryDocument> {
  const journal = await JournalEntry.findById(journalId);
  if (!journal) throw new AppError(404, 'القيد اليومي غير موجود', 'JOURNAL_NOT_FOUND');
  if (journal.status !== 'draft') throw new AppError(400, 'لا يمكن تعديل قيد معتمد', 'JOURNAL_ALREADY_POSTED');

  const account = await Account.findById(line.accountId);
  if (!account) throw new AppError(404, 'الحساب غير موجود', 'ACCOUNT_NOT_FOUND');
  if (!account.isActive) throw new AppError(400, `الحساب ${account.nameAr} غير نشط`, 'ACCOUNT_INACTIVE');

  const debit = round2(line.debit || 0);
  const credit = round2(line.credit || 0);

  if (debit < 0 || credit < 0) throw new AppError(400, 'المبالغ لا يمكن أن تكون سالبة', 'JOURNAL_INVALID_LINE');
  if (debit === 0 && credit === 0) throw new AppError(400, 'يجب أن يكون للسطر مبلغ مدين أو دائن', 'JOURNAL_INVALID_LINE');
  if (debit > 0 && credit > 0) throw new AppError(400, 'لا يمكن أن يكون السطر مدين ودائن في نفس الوقت', 'JOURNAL_INVALID_LINE');

  journal.lines.push({
    account: line.accountId as any,
    debit,
    credit,
    description: line.description,
    reference: line.reference,
  } as IJournalLine);

  await journal.save();
  return journal;
}

export async function removeJournalLine(journalId: string, lineIndex: number): Promise<IJournalEntryDocument> {
  const journal = await JournalEntry.findById(journalId);
  if (!journal) throw new AppError(404, 'القيد اليومي غير موجود', 'JOURNAL_NOT_FOUND');
  if (journal.status !== 'draft') throw new AppError(400, 'لا يمكن تعديل قيد معتمد', 'JOURNAL_ALREADY_POSTED');
  if (lineIndex < 0 || lineIndex >= journal.lines.length) {
    throw new AppError(400, 'رقم السطر غير صالح', 'JOURNAL_INVALID_LINE');
  }

  journal.lines.splice(lineIndex, 1);
  await journal.save();
  return journal;
}

export async function validateJournal(journalId: string): Promise<{
  isValid: boolean;
  totalDebit: number;
  totalCredit: number;
  balance: number;
  errors: string[];
}> {
  const journal = await JournalEntry.findById(journalId);
  if (!journal) throw new AppError(404, 'القيد اليومي غير موجود', 'JOURNAL_NOT_FOUND');

  const errors: string[] = [];

  if (journal.lines.length < 2) {
    errors.push('القيد يجب أن يحتوي على سطرين على الأقل');
  }

  // Check accounts
  const accountIds = journal.lines.map((l) => String(l.account));
  const accounts = await Account.find({ _id: { $in: accountIds } });
  if (accounts.length !== accountIds.length) {
    errors.push('أحد الحسابات المرجعية غير موجودة');
  }
  for (const acc of accounts) {
    if (!acc.isActive) errors.push(`الحساب ${acc.nameAr} غير نشط`);
  }

  // Check each line
  for (let i = 0; i < journal.lines.length; i++) {
    const line = journal.lines[i];
    if (line.debit < 0 || line.credit < 0) errors.push(`السطر ${i + 1}: المبالغ لا يمكن أن تكون سالبة`);
    if (line.debit === 0 && line.credit === 0) errors.push(`السطر ${i + 1}: يجب أن يكون مدين أو دائن`);
    if (line.debit > 0 && line.credit > 0) errors.push(`السطر ${i + 1}: لا يمكن أن يكون مدين ودائن معاً`);
  }

  // Check balance
  const totalDebit = round2(journal.lines.reduce((sum, l) => sum + l.debit, 0));
  const totalCredit = round2(journal.lines.reduce((sum, l) => sum + l.credit, 0));
  const balance = round2(totalDebit - totalCredit);

  if (Math.abs(balance) > 0.001) {
    errors.push('القيد غير متوازن - يجب أن يكون إجمالي المدين يساوي إجمالي الدائن');
  }

  // Check period
  const entryMonth = journal.entryDate.getMonth() + 1;
  const entryYear = journal.entryDate.getFullYear();
  const period = await AccountingPeriod.findOne({ year: entryYear, month: entryMonth });
  if (period && period.status === 'closed') {
    errors.push('الفترة المحاسبية مغلقة - لا يمكن الترحيل');
  }

  return { isValid: errors.length === 0, totalDebit, totalCredit, balance, errors };
}

export async function postJournal(journalId: string, postedBy: string): Promise<IJournalEntryDocument> {
  const journal = await JournalEntry.findById(journalId);
  if (!journal) throw new AppError(404, 'القيد اليومي غير موجود', 'JOURNAL_NOT_FOUND');
  if (journal.status === 'posted') throw new AppError(400, 'القيد معتمد مسبقاً', 'JOURNAL_ALREADY_POSTED');
  if (journal.status === 'reversed') throw new AppError(400, 'القيد معكوس مسبقاً', 'JOURNAL_ALREADY_REVERSED');

  // Validate
  const validation = await validateJournal(journalId);
  if (!validation.isValid) {
    throw new AppError(400, `القيد غير صالح: ${validation.errors.join('; ')}`, 'JOURNAL_UNBALANCED');
  }

  // Check period
  const entryMonth = journal.entryDate.getMonth() + 1;
  const entryYear = journal.entryDate.getFullYear();
  const period = await AccountingPeriod.findOne({ year: entryYear, month: entryMonth });
  if (period && period.status === 'closed') {
    throw new AppError(400, 'الفترة المحاسبية مغلقة', 'JOURNAL_PERIOD_CLOSED');
  }

  // Atomic post
  const result = await JournalEntry.findOneAndUpdate(
    { _id: journalId, status: 'draft' },
    {
      $set: {
        status: 'posted',
        postingDate: new Date(),
        postedAt: new Date(),
        postedBy: new mongoose.Types.ObjectId(postedBy),
      },
    },
    { new: true }
  );

  if (!result) {
    throw new AppError(400, 'فشل ترحيل القيد - قد يكون تم ترحيله بالفعل', 'JOURNAL_ALREADY_POSTED');
  }

  return result;
}

export async function reverseJournal(journalId: string, reason: string, reversedBy: string): Promise<IJournalEntryDocument> {
  const original = await JournalEntry.findById(journalId);
  if (!original) throw new AppError(404, 'القيد اليومي غير موجود', 'JOURNAL_NOT_FOUND');
  if (original.status !== 'posted') throw new AppError(400, 'فقط القيد المعتمد يمكن إلغاؤه', 'JOURNAL_ALREADY_REVERSED');
  if (original.reversalEntry) throw new AppError(400, 'تم إنشاء قيد إلغاء لهذا القيد مسبقاً', 'JOURNAL_ALREADY_REVERSED');

  // Create reversal lines (swap debit/credit)
  const reversalLines: IJournalLine[] = original.lines.map((line) => ({
    account: line.account,
    debit: line.credit,
    credit: line.debit,
    description: `إلغاء: ${line.description || ''}`,
    reference: line.reference,
    costCenter: line.costCenter,
    department: line.department,
    patient: line.patient,
    invoice: line.invoice,
    payment: line.payment,
    goodsReceipt: line.goodsReceipt,
    insuranceClaim: line.insuranceClaim,
  }));

  const reversalNumber = await nextJournalNumber();

  const reversal = await JournalEntry.create({
    journalNumber: reversalNumber,
    entryDate: new Date(),
    description: `إلغاء قيد ${original.journalNumber}: ${reason}`,
    sourceType: original.sourceType,
    sourceId: original.sourceId,
    eventType: 'reversal',
    status: 'posted',
    totalDebit: original.totalCredit,
    totalCredit: original.totalDebit,
    postingDate: new Date(),
    postedAt: new Date(),
    postedBy: new mongoose.Types.ObjectId(reversedBy),
    lines: reversalLines,
  });

  // Update original
  original.status = 'reversed';
  original.reversedBy = new mongoose.Types.ObjectId(reversedBy) as any;
  original.reversalEntry = reversal._id as any;
  original.reversalReason = reason;
  await original.save();

  return reversal;
}

export async function getJournal(id: string): Promise<IJournalEntryDocument> {
  const journal = await JournalEntry.findById(id)
    .populate('lines.account', 'code name nameAr type')
    .populate('postedBy', 'name email')
    .populate('reversedBy', 'name email')
    .populate('reversalEntry', 'journalNumber');
  if (!journal) throw new AppError(404, 'القيد اليومي غير موجود', 'JOURNAL_NOT_FOUND');
  return journal;
}

export async function listJournals(filters: {
  status?: JournalStatus;
  sourceType?: SourceType;
  dateFrom?: string;
  dateTo?: string;
  account?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const { status, sourceType, dateFrom, dateTo, account, search, page = 1, limit = 20 } = filters;
  const match: Record<string, any> = {};

  if (status) match.status = status;
  if (sourceType) match.sourceType = sourceType;
  if (dateFrom || dateTo) {
    match.entryDate = {};
    if (dateFrom) match.entryDate.$gte = new Date(dateFrom);
    if (dateTo) match.entryDate.$lte = new Date(dateTo);
  }
  if (search) {
    const safe = escapeRegexSafe(String(search).slice(0, 120));
    match.$or = [
      { journalNumber: { $regex: safe, $options: 'i' } },
      { description: { $regex: safe, $options: 'i' } },
    ];
  }

  // Account filter requires checking lines
  if (account) {
    const matchingJournals = await JournalEntry.find({ 'lines.account': account }).select('_id').lean();
    match._id = { $in: matchingJournals.map((j) => j._id) };
  }

  const skip = (page - 1) * limit;
  const [data, total] = await Promise.all([
    JournalEntry.find(match)
      .populate('postedBy', 'name')
      .sort({ entryDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    JournalEntry.countDocuments(match),
  ]);
  return { data, pagination: paginationMeta(total, page, limit) };
}

export async function createSystemJournal(input: {
  sourceType: SourceType;
  sourceId: string;
  eventType: string;
  description: string;
  entryDate?: Date;
  lines: Array<{ accountId: string; debit: number; credit: number; description?: string }>;
  idempotencyKey?: string;
}): Promise<IJournalEntryDocument> {
  return createJournal({
    entryDate: input.entryDate,
    description: input.description,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    eventType: input.eventType,
    idempotencyKey: input.idempotencyKey,
    lines: input.lines.map((l) => ({
      accountId: l.accountId,
      debit: l.debit,
      credit: l.credit,
      description: l.description,
    })),
  });
}

/* ═══════════════════════════════════════════════════════════════
   PERIOD MANAGEMENT
   ═══════════════════════════════════════════════════════════════ */

export async function createPeriod(year: number, month: number): Promise<IAccountingPeriodDocument> {
  const existing = await AccountingPeriod.findOne({ year, month });
  if (existing) throw new AppError(409, 'الفترة المحاسبية موجودة مسبقاً', 'PERIOD_ALREADY_EXISTS');

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59, 999);

  return AccountingPeriod.create({ year, month, startDate, endDate, status: 'open' });
}

export async function listPeriods(filters?: { status?: string; year?: number }) {
  const match: Record<string, any> = {};
  if (filters?.status) match.status = filters.status;
  if (filters?.year) match.year = filters.year;
  return AccountingPeriod.find(match).sort({ year: -1, month: -1 }).lean();
}

export async function getPeriod(id: string): Promise<IAccountingPeriodDocument> {
  const period = await AccountingPeriod.findById(id);
  if (!period) throw new AppError(404, 'الفترة المحاسبية غير موجودة', 'PERIOD_NOT_FOUND');
  return period;
}

export async function getCurrentPeriod(): Promise<IAccountingPeriodDocument | null> {
  const now = new Date();
  return AccountingPeriod.findOne({ year: now.getFullYear(), month: now.getMonth() + 1 });
}

export async function closePeriod(periodId: string, closedBy: string): Promise<IAccountingPeriodDocument> {
  const period = await AccountingPeriod.findById(periodId);
  if (!period) throw new AppError(404, 'الفترة المحاسبية غير موجودة', 'PERIOD_NOT_FOUND');
  if (period.status === 'closed') throw new AppError(400, 'الفترة مغلقة مسبقاً', 'PERIOD_ALREADY_CLOSED');

  // Check no unposted drafts in this period
  const draftCount = await JournalEntry.countDocuments({
    status: 'draft',
    entryDate: { $gte: period.startDate, $lte: period.endDate },
  });
  if (draftCount > 0) {
    throw new AppError(400, `يوجد ${draftCount} قيود مسودة غير مرحلة في هذه الفترة`, 'PERIOD_HAS_INVALID_DATA');
  }

  // Check all posted entries are balanced
  const unbalanced = await JournalEntry.aggregate([
    { $match: { status: 'posted', entryDate: { $gte: period.startDate, $lte: period.endDate } } },
    { $addFields: { diff: { $subtract: ['$totalDebit', '$totalCredit'] } } },
    { $match: { diff: { $ne: 0 } } },
    { $limit: 1 },
  ]);
  if (unbalanced.length > 0) {
    throw new AppError(400, 'يوجد قيود غير متوازنة في هذه الفترة', 'PERIOD_HAS_INVALID_DATA');
  }

  period.status = 'closed';
  period.closedAt = new Date();
  period.closedBy = new mongoose.Types.ObjectId(closedBy) as any;
  await period.save();

  return period;
}

/* ═══════════════════════════════════════════════════════════════
   ACCOUNT BALANCES & GENERAL LEDGER
   ═══════════════════════════════════════════════════════════════ */

export async function getAccountBalance(params: {
  accountId: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<{
  account: IAccountDocument;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingBalance: number;
  normalBalance: 'debit' | 'credit';
}> {
  const account = await Account.findById(params.accountId);
  if (!account) throw new AppError(404, 'الحساب غير موجود', 'ACCOUNT_NOT_FOUND');

  const match: Record<string, any> = { status: 'posted', 'lines.account': account._id };

  const [result] = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    { $match: { 'lines.account': account._id } },
    {
      $group: {
        _id: null,
        totalDebit: { $sum: '$lines.debit' },
        totalCredit: { $sum: '$lines.credit' },
      },
    },
  ]);

  const totalDebit = result?.totalDebit || 0;
  const totalCredit = result?.totalCredit || 0;

  // Net balance based on normal balance direction
  const closingBalance = account.normalBalance === 'debit'
    ? round2(totalDebit - totalCredit)
    : round2(totalCredit - totalDebit);

  return {
    account,
    openingDebit: 0,
    openingCredit: 0,
    periodDebit: round2(totalDebit),
    periodCredit: round2(totalCredit),
    closingBalance,
    normalBalance: account.normalBalance,
  };
}

export async function getGeneralLedger(params: {
  accountId: string;
  dateFrom?: string;
  dateTo?: string;
  sourceType?: string;
  patientId?: string;
  invoiceId?: string;
  paymentId?: string;
  page?: number;
  limit?: number;
}) {
  const { accountId, dateFrom, dateTo, sourceType, patientId, invoiceId, paymentId, page = 1, limit = 50 } = params;

  const account = await Account.findById(accountId);
  if (!account) throw new AppError(404, 'الحساب غير موجود', 'ACCOUNT_NOT_FOUND');

  const match: Record<string, any> = { status: 'posted', 'lines.account': new mongoose.Types.ObjectId(accountId) };
  if (dateFrom || dateTo) {
    match.entryDate = {};
    if (dateFrom) match.entryDate.$gte = new Date(dateFrom);
    if (dateTo) match.entryDate.$lte = new Date(dateTo);
  }
  if (sourceType) match.sourceType = sourceType;

  // Get journal IDs that match patient/invoice/payment filters
  if (patientId || invoiceId || paymentId) {
    const lineMatch: Record<string, any> = {};
    if (patientId) lineMatch['lines.patient'] = new mongoose.Types.ObjectId(patientId);
    if (invoiceId) lineMatch['lines.invoice'] = new mongoose.Types.ObjectId(invoiceId);
    if (paymentId) lineMatch['lines.payment'] = new mongoose.Types.ObjectId(paymentId);

    const matchingEntries = await JournalEntry.find({ ...match, ...lineMatch }).select('_id').lean();
    match._id = { $in: matchingEntries.map((e) => e._id) };
  }

  const skip = (page - 1) * limit;
  const [entries, total] = await Promise.all([
    JournalEntry.find(match)
      .sort({ entryDate: 1, createdAt: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    JournalEntry.countDocuments(match),
  ]);

  // Build ledger rows
  const ledger = entries.flatMap((entry) =>
    entry.lines
      .filter((line) => String(line.account) === accountId)
      .map((line) => ({
        date: entry.entryDate,
        journalNumber: entry.journalNumber,
        description: line.description || entry.description,
        sourceType: entry.sourceType,
        debit: line.debit,
        credit: line.credit,
        reference: line.reference,
      }))
  );

  // Calculate running balance
  let runningBalance = 0;
  for (const row of ledger) {
    if (account.normalBalance === 'debit') {
      runningBalance += row.debit - row.credit;
    } else {
      runningBalance += row.credit - row.debit;
    }
    (row as any).runningBalance = round2(runningBalance);
  }

  return { account, ledger, runningBalance: round2(runningBalance), pagination: paginationMeta(total, page, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   REPORTS
   ═══════════════════════════════════════════════════════════════ */

export async function getTrialBalance(params: {
  dateFrom?: string;
  dateTo?: string;
}) {
  const match: Record<string, any> = { status: 'posted' };
  if (params.dateFrom || params.dateTo) {
    match.entryDate = {};
    if (params.dateFrom) match.entryDate.$gte = new Date(params.dateFrom);
    if (params.dateTo) match.entryDate.$lte = new Date(params.dateTo);
  }

  const results = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    {
      $group: {
        _id: '$lines.account',
        totalDebit: { $sum: '$lines.debit' },
        totalCredit: { $sum: '$lines.credit' },
      },
    },
    {
      $lookup: {
        from: 'accounts',
        localField: '_id',
        foreignField: '_id',
        as: 'account',
      },
    },
    { $unwind: '$account' },
    { $sort: { 'account.code': 1 } },
  ]);

  let grandTotalDebit = 0;
  let grandTotalCredit = 0;

  const accounts = results.map((r: any) => {
    const totalDebit = round2(r.totalDebit);
    const totalCredit = round2(r.totalCredit);
    grandTotalDebit += totalDebit;
    grandTotalCredit += totalCredit;

    const balance = r.account.normalBalance === 'debit'
      ? round2(totalDebit - totalCredit)
      : round2(totalCredit - totalDebit);

    return {
      account: r.account,
      totalDebit,
      totalCredit,
      balance,
      balanceDirection: balance >= 0 ? 'debit' : 'credit',
    };
  });

  return {
    accounts,
    totalDebit: round2(grandTotalDebit),
    totalCredit: round2(grandTotalCredit),
    isBalanced: Math.abs(round2(grandTotalDebit - grandTotalCredit)) < 0.001,
    dateRange: { from: params.dateFrom, to: params.dateTo },
  };
}

export async function getProfitAndLoss(params: {
  dateFrom?: string;
  dateTo?: string;
  department?: string;
}) {
  const match: Record<string, any> = { status: 'posted' };
  if (params.dateFrom || params.dateTo) {
    match.entryDate = {};
    if (params.dateFrom) match.entryDate.$gte = new Date(params.dateFrom);
    if (params.dateTo) match.entryDate.$lte = new Date(params.dateTo);
  }

  const results = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    {
      $lookup: {
        from: 'accounts',
        localField: 'lines.account',
        foreignField: '_id',
        as: 'accountDoc',
      },
    },
    { $unwind: '$accountDoc' },
    { $match: { 'accountDoc.type': { $in: ['revenue', 'expense'] } } },
    {
      $group: {
        _id: { accountId: '$lines.account', type: '$accountDoc.type', name: '$accountDoc.name', nameAr: '$accountDoc.nameAr', code: '$accountDoc.code' },
        totalDebit: { $sum: '$lines.debit' },
        totalCredit: { $sum: '$lines.credit' },
      },
    },
    { $sort: { '_id.code': 1 } },
  ]);

  let totalRevenue = 0;
  let totalExpenses = 0;
  const revenueAccounts: any[] = [];
  const expenseAccounts: any[] = [];

  for (const r of results) {
    const net = r._id.type === 'revenue'
      ? round2(r.totalCredit - r.totalDebit)
      : round2(r.totalDebit - r.totalCredit);

    const entry = { account: r._id, net };
    if (r._id.type === 'revenue') {
      totalRevenue += net;
      revenueAccounts.push(entry);
    } else {
      totalExpenses += net;
      expenseAccounts.push(entry);
    }
  }

  return {
    revenue: { accounts: revenueAccounts, total: round2(totalRevenue) },
    expenses: { accounts: expenseAccounts, total: round2(totalExpenses) },
    netIncome: round2(totalRevenue - totalExpenses),
    dateRange: { from: params.dateFrom, to: params.dateTo },
  };
}

export async function getBalanceSheet(params: {
  asOfDate?: string;
}) {
  const match: Record<string, any> = { status: 'posted' };
  if (params.asOfDate) {
    /* A calendar date means "as of the end of that day". Comparing against
       midnight dropped every posting made during the day itself, so the screen
       showed an empty balance sheet whenever the date was today. */
    const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(params.asOfDate);
    const asOf = parts
      ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 23, 59, 59, 999)
      : new Date(params.asOfDate);
    if (!Number.isNaN(asOf.getTime())) {
      match.entryDate = { $lte: asOf };
    }
  }

  // Get asset/liability/equity accounts
  const results = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    {
      $lookup: {
        from: 'accounts',
        localField: 'lines.account',
        foreignField: '_id',
        as: 'accountDoc',
      },
    },
    { $unwind: '$accountDoc' },
    { $match: { 'accountDoc.type': { $in: ['asset', 'liability', 'equity'] } } },
    {
      $group: {
        _id: { accountId: '$lines.account', type: '$accountDoc.type', name: '$accountDoc.name', nameAr: '$accountDoc.nameAr', code: '$accountDoc.code', normalBalance: '$accountDoc.normalBalance' },
        totalDebit: { $sum: '$lines.debit' },
        totalCredit: { $sum: '$lines.credit' },
      },
    },
    { $sort: { '_id.code': 1 } },
  ]);

  // Get revenue/expense accounts for net income
  const incomeResults = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    {
      $lookup: {
        from: 'accounts',
        localField: 'lines.account',
        foreignField: '_id',
        as: 'accountDoc',
      },
    },
    { $unwind: '$accountDoc' },
    { $match: { 'accountDoc.type': { $in: ['revenue', 'expense'] } } },
    {
      $group: {
        _id: { type: '$accountDoc.type', normalBalance: '$accountDoc.normalBalance' },
        totalDebit: { $sum: '$lines.debit' },
        totalCredit: { $sum: '$lines.credit' },
      },
    },
  ]);

  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquity = 0;

  const assetAccounts: any[] = [];
  const liabilityAccounts: any[] = [];
  const equityAccounts: any[] = [];

  for (const r of results) {
    const net = r._id.normalBalance === 'debit'
      ? round2(r.totalDebit - r.totalCredit)
      : round2(r.totalCredit - r.totalDebit);

    const entry = { account: r._id, balance: net };

    switch (r._id.type) {
      case 'asset':
        totalAssets += net;
        assetAccounts.push(entry);
        break;
      case 'liability':
        totalLiabilities += net;
        liabilityAccounts.push(entry);
        break;
      case 'equity':
        totalEquity += net;
        equityAccounts.push(entry);
        break;
    }
  }

  // Compute net income (revenue - expenses) to include in equity for accounting equation
  let totalRevenue = 0;
  let totalExpenses = 0;
  for (const r of incomeResults) {
    if (r._id.type === 'revenue') {
      totalRevenue += r._id.normalBalance === 'credit'
        ? round2(r.totalCredit - r.totalDebit)
        : round2(r.totalDebit - r.totalCredit);
    } else if (r._id.type === 'expense') {
      totalExpenses += r._id.normalBalance === 'debit'
        ? round2(r.totalDebit - r.totalCredit)
        : round2(r.totalCredit - r.totalDebit);
    }
  }

  const netIncome = round2(totalRevenue - totalExpenses);
  const totalEquityWithNetIncome = round2(totalEquity + netIncome);

  const isBalanced = Math.abs(round2(totalAssets - (totalLiabilities + totalEquityWithNetIncome))) < 0.001;

  return {
    assets: { accounts: assetAccounts, total: round2(totalAssets) },
    liabilities: { accounts: liabilityAccounts, total: round2(totalLiabilities) },
    equity: { accounts: equityAccounts, total: round2(totalEquity), netIncome },
    isBalanced,
    dateRange: { asOf: params.asOfDate },
  };
}

export async function getAccountsReceivable() {
  // Aggregate patient receivables from posted invoices
  const Invoice = mongoose.model('Invoice');
  const results = await Invoice.aggregate([
    { $match: { status: { $in: ['issued', 'partially_paid'] } } },
    {
      $group: {
        _id: '$patient',
        totalBilled: { $sum: '$total' },
        totalPaid: { $sum: '$amountPaid' },
        outstanding: { $sum: '$balance' },
      },
    },
    { $match: { outstanding: { $gt: 0 } } },
    {
      $lookup: { from: 'patients', localField: '_id', foreignField: '_id', as: 'patient' },
    },
    { $unwind: { path: '$patient', preserveNullAndEmptyArrays: true } },
    { $sort: { outstanding: -1 } },
  ]);

  // Insurance receivables
  const InsuranceClaim = mongoose.model('InsuranceClaim');
  const insuranceResults = await InsuranceClaim.aggregate([
    { $match: { status: { $in: ['approved', 'partially_approved'] } } },
    {
      $group: {
        _id: null,
        totalApproved: { $sum: '$totals.approvedAmount' },
      },
    },
  ]);

  return {
    patientReceivables: results,
    totalPatientOutstanding: results.reduce((sum: number, r: any) => sum + (r.outstanding || 0), 0),
    insuranceReceivable: insuranceResults[0]?.totalApproved || 0,
    totalOutstanding: results.reduce((sum: number, r: any) => sum + (r.outstanding || 0), 0) + (insuranceResults[0]?.totalApproved || 0),
  };
}

export async function getAccountsPayable() {
  const GoodsReceipt = mongoose.model('GoodsReceipt');
  /* Goods receipts only ever reach 'posted' through the procurement flow, so a
     filter that accepts 'received'/'completed' alone made the payables report
     permanently empty even with received goods on the books. */
  const results = await GoodsReceipt.aggregate([
    { $match: { status: { $in: ['posted', 'received', 'completed'] } } },
    {
      $group: {
        _id: '$supplier',
        totalAmount: { $sum: '$totalAmount' },
        count: { $sum: 1 },
      },
    },
    {
      $lookup: { from: 'suppliers', localField: '_id', foreignField: '_id', as: 'supplier' },
    },
    { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } },
    { $sort: { totalAmount: -1 } },
  ]);

  return {
    supplierPayables: results,
    totalPayable: results.reduce((sum: number, r: any) => sum + (r.totalAmount || 0), 0),
  };
}

export async function getDashboard() {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Today's posted journals
  const [todayAgg] = await JournalEntry.aggregate([
    { $match: { status: 'posted', postedAt: { $gte: todayStart } } },
    {
      $group: {
        _id: null,
        totalDebit: { $sum: '$totalDebit' },
        totalCredit: { $sum: '$totalCredit' },
        count: { $sum: 1 },
      },
    },
  ]);

  // Current period
  const currentPeriod = await AccountingPeriod.findOne({ year: now.getFullYear(), month: now.getMonth() + 1 });

  // Total accounts count
  const accountCount = await Account.countDocuments({ isActive: true });

  // Draft journals count
  const draftCount = await JournalEntry.countDocuments({ status: 'draft' });

  return {
    today: {
      totalDebit: todayAgg?.totalDebit || 0,
      totalCredit: todayAgg?.totalCredit || 0,
      journalCount: todayAgg?.count || 0,
    },
    currentPeriod: currentPeriod ? {
      year: currentPeriod.year,
      month: currentPeriod.month,
      status: currentPeriod.status,
    } : null,
    accountCount,
    draftJournals: draftCount,
  };
}
