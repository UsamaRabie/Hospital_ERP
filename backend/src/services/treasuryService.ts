import mongoose from 'mongoose';
import CashDrawer, { ICashDrawerDocument } from '../models/CashDrawer';
import CashierSession, { ICashierSessionDocument } from '../models/CashierSession';
import CashMovement, { ICashMovementDocument } from '../models/CashMovement';
import CashDeposit, { ICashDepositDocument } from '../models/CashDeposit';
import TreasuryAccount, { ITreasuryAccountDocument } from '../models/TreasuryAccount';
import TreasuryTransfer, { ITreasuryTransferDocument } from '../models/TreasuryTransfer';
import DailyFinancialClose, { IDailyFinancialCloseDocument } from '../models/DailyFinancialClose';
import { nextSessionNumber, nextCashMovementNumber, nextDepositNumber, nextTransferNumber } from './counterService';
import { AppError } from './invoiceService';
import { round2 } from './billingMath';
import { toNumber } from '../utils/money';

function paginationMeta(total: number, page: number, limit: number) {
  return { total, page, limit, pages: Math.ceil(total / limit) };
}

/* ═══════════════════════════════════════════════════════════════
   CASH DRAWER CRUD
   ═══════════════════════════════════════════════════════════════ */

export async function createDrawer(input: {
  drawerNumber: string;
  drawerName: string;
  nameAr?: string;
  location?: string;
  branch?: string;
  defaultCurrency?: string;
  maxBalance?: number;
  createdBy?: string;
}): Promise<ICashDrawerDocument> {
  const existing = await CashDrawer.findOne({ drawerNumber: input.drawerNumber });
  if (existing) throw new AppError(409, 'رقم الخزنة موجود مسبقاً', 'DRAWER_NUMBER_DUPLICATE');

  return CashDrawer.create({
    drawerNumber: input.drawerNumber,
    drawerName: input.drawerName,
    nameAr: input.nameAr,
    location: input.location,
    branch: input.branch ? new mongoose.Types.ObjectId(input.branch) : undefined,
    defaultCurrency: input.defaultCurrency || 'SAR',
    maxBalance: input.maxBalance,
    createdBy: input.createdBy ? new mongoose.Types.ObjectId(input.createdBy) : undefined,
  });
}

export async function getDrawer(id: string): Promise<ICashDrawerDocument> {
  const drawer = await CashDrawer.findById(id);
  if (!drawer) throw new AppError(404, 'الخزنة غير موجودة', 'DRAWER_NOT_FOUND');
  return drawer;
}

export async function listDrawers(filters?: { branch?: string; status?: string; page?: number; limit?: number }) {
  const match: Record<string, any> = {};
  if (filters?.branch) match.branch = new mongoose.Types.ObjectId(filters.branch);
  if (filters?.status) match.status = filters.status;
  const page = filters?.page || 1;
  const limit = filters?.limit || 20;
  const [drawers, total] = await Promise.all([
    CashDrawer.find(match).sort({ drawerNumber: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    CashDrawer.countDocuments(match),
  ]);
  return { drawers, pagination: paginationMeta(total, page, limit) };
}

export async function updateDrawer(id: string, updates: Partial<{
  drawerName: string;
  nameAr: string;
  location: string;
  branch: string;
  maxBalance: number;
  status: string;
}>): Promise<ICashDrawerDocument> {
  /* Whitelist-merge: never trust raw caller fields for a financial record.
     Protected fields (currentSession, cashBalance, createdBy) are unreachable
     even if a caller smuggles them into the payload. */
  const allowed = ['drawerName', 'nameAr', 'location', 'branch', 'maxBalance', 'status'];
  const set: Record<string, unknown> = {};
  for (const key of allowed) if ((updates as Record<string, unknown>)[key] !== undefined) set[key] = (updates as Record<string, unknown>)[key];
  if (set.branch) set.branch = new mongoose.Types.ObjectId(set.branch as string);
  const drawer = await CashDrawer.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true });
  if (!drawer) throw new AppError(404, 'الخزنة غير موجودة', 'DRAWER_NOT_FOUND');
  return drawer;
}

/* ═══════════════════════════════════════════════════════════════
   CASHIER SESSIONS
   ═══════════════════════════════════════════════════════════════ */

export async function openSession(input: {
  drawerId: string;
  cashierId: string;
  branch?: string;
  openingBalance: number;
  notes?: string;
  createdBy?: string;
}): Promise<ICashierSessionDocument> {
  const drawer = await getDrawer(input.drawerId);
  if (drawer.status !== 'active') throw new AppError(400, 'الخزنة غير نشطة', 'DRAWER_INACTIVE');

  const openSession = await CashierSession.findOne({ drawer: drawer._id, status: 'open' });
  if (openSession) throw new AppError(409, 'يوجد جلسة مفتوحة لهذه الخزنة', 'SESSION_ALREADY_OPEN');

  const sessionNumber = await nextSessionNumber();
  const session = await CashierSession.create({
    sessionNumber,
    drawer: drawer._id,
    cashier: new mongoose.Types.ObjectId(input.cashierId),
    branch: input.branch ? new mongoose.Types.ObjectId(input.branch) : drawer.branch,
    openingBalance: round2(input.openingBalance),
    notes: input.notes,
    createdBy: input.createdBy ? new mongoose.Types.ObjectId(input.createdBy) : undefined,
  });

  await CashDrawer.findByIdAndUpdate(drawer._id, { currentSession: session._id });
  return session;
}

export async function closeSession(input: {
  sessionId: string;
  actualClosingBalance: number;
  closingUserId: string;
  notes?: string;
}): Promise<ICashierSessionDocument> {
  const session = await CashierSession.findById(input.sessionId);
  if (!session) throw new AppError(404, 'الجلسة غير موجودة', 'SESSION_NOT_FOUND');
  if (session.status !== 'open') throw new AppError(400, 'الجلسة ليست مفتوحة', 'SESSION_NOT_OPEN');

  const movements = await CashMovement.find({ session: session._id });
  /* Amounts are Decimal128. Adding one to a plain number gives NaN, which used
     to land in the closed session as a NaN expected balance and variance. */
  const totalIn = movements
    .filter((m) => ['collection', 'transfer_in', 'adjustment'].includes(m.movementType))
    .reduce((sum, m) => sum + toNumber(m.amount), 0);
  const totalOut = movements
    .filter((m) => ['petty_cash', 'transfer_out', 'expense_payment'].includes(m.movementType))
    .reduce((sum, m) => sum + toNumber(m.amount), 0);

  const expectedClosing = round2(toNumber(session.openingBalance) + totalIn - totalOut);
  const actual = round2(input.actualClosingBalance);
  const difference = round2(actual - expectedClosing);

  const updated = await CashierSession.findByIdAndUpdate(
    input.sessionId,
    {
      $set: {
        status: 'closed',
        closedAt: new Date(),
        closingUser: new mongoose.Types.ObjectId(input.closingUserId),
        expectedClosingBalance: expectedClosing,
        actualClosingBalance: actual,
        difference,
        closed: true,
        notes: input.notes || session.notes,
      },
    },
    { new: true }
  );

  await CashDrawer.findByIdAndUpdate(session.drawer, { $unset: { currentSession: 1 } });
  return updated!;
}

export async function reconcileSession(input: {
  sessionId: string;
  reconciledBy: string;
  notes?: string;
}): Promise<ICashierSessionDocument> {
  const session = await CashierSession.findById(input.sessionId);
  if (!session) throw new AppError(404, 'الجلسة غير موجودة', 'SESSION_NOT_FOUND');
  if (session.status !== 'closed') throw new AppError(400, 'يجب إغلاق الجلسة أولاً', 'SESSION_NOT_CLOSED');

  const updated = await CashierSession.findByIdAndUpdate(
    input.sessionId,
    {
      $set: {
        status: 'reconciled',
        reconciledAt: new Date(),
        reconciledBy: new mongoose.Types.ObjectId(input.reconciledBy),
        reconciliationNotes: input.notes,
      },
    },
    { new: true }
  );
  return updated!;
}

export async function getSession(id: string): Promise<ICashierSessionDocument> {
  const session = await CashierSession.findById(id);
  if (!session) throw new AppError(404, 'الجلسة غير موجودة', 'SESSION_NOT_FOUND');
  return session;
}

export async function listSessions(filters?: { drawerId?: string; cashierId?: string; status?: string; page?: number; limit?: number }) {
  const match: Record<string, any> = {};
  if (filters?.drawerId) match.drawer = new mongoose.Types.ObjectId(filters.drawerId);
  if (filters?.cashierId) match.cashier = new mongoose.Types.ObjectId(filters.cashierId);
  if (filters?.status) match.status = filters.status;
  const page = filters?.page || 1;
  const limit = filters?.limit || 20;
  const [sessions, total] = await Promise.all([
    CashierSession.find(match).sort({ openedAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('drawer', 'drawerNumber drawerName')
      .populate('cashier', 'name email')
      .lean(),
    CashierSession.countDocuments(match),
  ]);
  return { sessions, pagination: paginationMeta(total, page, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   CASH MOVEMENTS
   ═══════════════════════════════════════════════════════════════ */

export async function recordMovement(input: {
  movementType: string;
  drawerId: string;
  sessionId: string;
  amount: number;
  currency?: string;
  description?: string;
  referenceModel?: string;
  referenceId?: string;
  counterpartyDrawerId?: string;
  paymentId?: string;
  invoiceId?: string;
  expenseId?: string;
  patientId?: string;
  doctorId?: string;
  departmentId?: string;
  branchId?: string;
  idempotencyKey?: string;
  createdBy?: string;
}): Promise<ICashMovementDocument> {
  if (input.idempotencyKey) {
    const existing = await CashMovement.findOne({ idempotencyKey: input.idempotencyKey });
    if (existing) return existing;
  }

  const session = await CashierSession.findById(input.sessionId);
  if (!session || session.status !== 'open') throw new AppError(400, 'جلسة الخزنة غير نشطة', 'SESSION_NOT_OPEN');

  const movementNumber = await nextCashMovementNumber();
  const movement = await CashMovement.create({
    movementNumber,
    movementType: input.movementType,
    drawer: new mongoose.Types.ObjectId(input.drawerId),
    session: new mongoose.Types.ObjectId(input.sessionId),
    amount: round2(input.amount),
    currency: input.currency || 'SAR',
    description: input.description,
    referenceModel: input.referenceModel,
    referenceId: input.referenceId ? new mongoose.Types.ObjectId(input.referenceId) : undefined,
    counterpartyDrawer: input.counterpartyDrawerId ? new mongoose.Types.ObjectId(input.counterpartyDrawerId) : undefined,
    payment: input.paymentId ? new mongoose.Types.ObjectId(input.paymentId) : undefined,
    invoice: input.invoiceId ? new mongoose.Types.ObjectId(input.invoiceId) : undefined,
    expense: input.expenseId ? new mongoose.Types.ObjectId(input.expenseId) : undefined,
    patient: input.patientId ? new mongoose.Types.ObjectId(input.patientId) : undefined,
    doctor: input.doctorId ? new mongoose.Types.ObjectId(input.doctorId) : undefined,
    department: input.departmentId ? new mongoose.Types.ObjectId(input.departmentId) : undefined,
    branch: input.branchId ? new mongoose.Types.ObjectId(input.branchId) : undefined,
    idempotencyKey: input.idempotencyKey,
    createdBy: input.createdBy ? new mongoose.Types.ObjectId(input.createdBy) : undefined,
  });

  return movement;
}

export async function reverseMovement(input: {
  movementId: string;
  reason: string;
  reversedBy: string;
}): Promise<ICashMovementDocument> {
  const movement = await CashMovement.findById(input.movementId);
  if (!movement) throw new AppError(404, 'الحركة غير موجودة', 'MOVEMENT_NOT_FOUND');
  if (movement.reversedAt) throw new AppError(400, 'تم استرداد هذه الحركة مسبقاً', 'MOVEMENT_ALREADY_REVERSED');

  const reversalMovement = await recordMovement({
    movementType: 'reversal',
    drawerId: String(movement.drawer),
    sessionId: String(movement.session),
    amount: movement.amount,
    currency: movement.currency,
    description: `استرداد: ${input.reason}`,
    idempotencyKey: `reversal:${movement._id}:${Date.now()}`,
    createdBy: input.reversedBy,
  });

  await CashMovement.findByIdAndUpdate(input.movementId, {
    $set: {
      reversedBy: new mongoose.Types.ObjectId(input.reversedBy),
      reversalReason: input.reason,
      reversedAt: new Date(),
    },
  });

  return reversalMovement;
}

export async function getMovement(id: string): Promise<ICashMovementDocument> {
  const movement = await CashMovement.findById(id);
  if (!movement) throw new AppError(404, 'الحركة غير موجودة', 'MOVEMENT_NOT_FOUND');
  return movement;
}

export async function listMovements(filters?: {
  drawerId?: string;
  sessionId?: string;
  movementType?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}) {
  const match: Record<string, any> = {};
  if (filters?.drawerId) match.drawer = new mongoose.Types.ObjectId(filters.drawerId);
  if (filters?.sessionId) match.session = new mongoose.Types.ObjectId(filters.sessionId);
  if (filters?.movementType) match.movementType = filters.movementType;
  if (filters?.startDate || filters?.endDate) {
    match.createdAt = {};
    if (filters?.startDate) match.createdAt.$gte = filters.startDate;
    if (filters?.endDate) match.createdAt.$lte = filters.endDate;
  }
  const page = filters?.page || 1;
  const limit = filters?.limit || 50;
  const [movements, total] = await Promise.all([
    CashMovement.find(match).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('drawer', 'drawerNumber drawerName')
      .populate('session', 'sessionNumber')
      .lean(),
    CashMovement.countDocuments(match),
  ]);
  return { movements, pagination: paginationMeta(total, page, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   CASH DEPOSITS
   ═══════════════════════════════════════════════════════════════ */

export async function createDeposit(input: {
  drawerId: string;
  sessionId?: string;
  treasuryAccountId: string;
  amount: number;
  currency?: string;
  depositDate?: Date;
  bankReference?: string;
  depositSlip?: string;
  depositedBy: string;
  notes?: string;
  createdBy?: string;
}): Promise<ICashDepositDocument> {
  const depositNumber = await nextDepositNumber();
  return CashDeposit.create({
    depositNumber,
    drawer: new mongoose.Types.ObjectId(input.drawerId),
    session: input.sessionId ? new mongoose.Types.ObjectId(input.sessionId) : undefined,
    treasuryAccount: new mongoose.Types.ObjectId(input.treasuryAccountId),
    amount: round2(input.amount),
    currency: input.currency || 'SAR',
    depositDate: input.depositDate || new Date(),
    bankReference: input.bankReference,
    depositSlip: input.depositSlip,
    depositedBy: new mongoose.Types.ObjectId(input.depositedBy),
    notes: input.notes,
    createdBy: input.createdBy ? new mongoose.Types.ObjectId(input.createdBy) : undefined,
  });
}

export async function confirmDeposit(input: {
  depositId: string;
  confirmedBy: string;
}): Promise<ICashDepositDocument> {
  const deposit = await CashDeposit.findById(input.depositId);
  if (!deposit) throw new AppError(404, 'الإيداع غير موجود', 'DEPOSIT_NOT_FOUND');
  if (deposit.status !== 'pending') throw new AppError(400, 'الإيداع ليس قيد المراجعة', 'DEPOSIT_NOT_PENDING');

  /* Guarded flip + balance credit: only one confirmer wins; the amount is
     credited to the destination treasury account so transfers can execute. */
  const confirmed = await CashDeposit.findOneAndUpdate(
    { _id: input.depositId, status: 'pending' },
    {
      $set: {
        status: 'confirmed',
        confirmedBy: new mongoose.Types.ObjectId(input.confirmedBy),
        confirmedAt: new Date(),
      },
    },
    { new: true }
  );
  if (!confirmed) throw new AppError(409, 'تم البت في هذا الإيداع مسبقاً', 'DEPOSIT_ALREADY_DECIDED');

  await TreasuryAccount.updateOne(
    { _id: deposit.treasuryAccount },
    { $inc: { balance: round2(deposit.amount) } }
  );

  return confirmed as unknown as ICashDepositDocument;
}

export async function rejectDeposit(input: {
  depositId: string;
  rejectedBy: string;
  reason: string;
}): Promise<ICashDepositDocument> {
  const deposit = await CashDeposit.findById(input.depositId);
  if (!deposit) throw new AppError(404, 'الإيداع غير موجود', 'DEPOSIT_NOT_FOUND');
  if (deposit.status !== 'pending') throw new AppError(400, 'الإيداع ليس قيد المراجعة', 'DEPOSIT_NOT_PENDING');

  return CashDeposit.findByIdAndUpdate(
    input.depositId,
    {
      $set: {
        status: 'rejected',
        rejectedBy: new mongoose.Types.ObjectId(input.rejectedBy),
        rejectedAt: new Date(),
        rejectionReason: input.reason,
      },
    },
    { new: true }
  ) as Promise<ICashDepositDocument>;
}

export async function getDeposit(id: string): Promise<ICashDepositDocument> {
  const deposit = await CashDeposit.findById(id);
  if (!deposit) throw new AppError(404, 'الإيداع غير موجود', 'DEPOSIT_NOT_FOUND');
  return deposit;
}

export async function listDeposits(filters?: {
  drawerId?: string;
  treasuryAccountId?: string;
  status?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}) {
  const match: Record<string, any> = {};
  if (filters?.drawerId) match.drawer = new mongoose.Types.ObjectId(filters.drawerId);
  if (filters?.treasuryAccountId) match.treasuryAccount = new mongoose.Types.ObjectId(filters.treasuryAccountId);
  if (filters?.status) match.status = filters.status;
  if (filters?.startDate || filters?.endDate) {
    match.depositDate = {};
    if (filters?.startDate) match.depositDate.$gte = filters.startDate;
    if (filters?.endDate) match.depositDate.$lte = filters.endDate;
  }
  const page = filters?.page || 1;
  const limit = filters?.limit || 20;
  const [deposits, total] = await Promise.all([
    CashDeposit.find(match).sort({ depositDate: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('drawer', 'drawerNumber drawerName')
      .populate('treasuryAccount', 'accountNumber accountName')
      .lean(),
    CashDeposit.countDocuments(match),
  ]);
  return { deposits, pagination: paginationMeta(total, page, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   TREASURY ACCOUNTS
   ═══════════════════════════════════════════════════════════════ */

export async function createTreasuryAccount(input: {
  accountNumber: string;
  accountName: string;
  nameAr?: string;
  type: string;
  bankName?: string;
  bankBranch?: string;
  iban?: string;
  currency?: string;
  glAccountId: string;
  branch?: string;
  isDefault?: boolean;
  notes?: string;
  createdBy?: string;
}): Promise<ITreasuryAccountDocument> {
  const existing = await TreasuryAccount.findOne({ accountNumber: input.accountNumber });
  if (existing) throw new AppError(409, 'رقم الحساب الخزني موجود مسبقاً', 'TREASURY_ACCOUNT_DUPLICATE');

  return TreasuryAccount.create({
    accountNumber: input.accountNumber,
    accountName: input.accountName,
    nameAr: input.nameAr,
    type: input.type as any,
    bankName: input.bankName,
    bankBranch: input.bankBranch,
    iban: input.iban,
    currency: input.currency || 'SAR',
    glAccount: new mongoose.Types.ObjectId(input.glAccountId),
    branch: input.branch ? new mongoose.Types.ObjectId(input.branch) : undefined,
    isDefault: input.isDefault || false,
    notes: input.notes,
    createdBy: input.createdBy ? new mongoose.Types.ObjectId(input.createdBy) : undefined,
  });
}

export async function getTreasuryAccount(id: string): Promise<ITreasuryAccountDocument> {
  const account = await TreasuryAccount.findById(id);
  if (!account) throw new AppError(404, 'الحساب الخزني غير موجود', 'TREASURY_ACCOUNT_NOT_FOUND');
  return account;
}

export async function listTreasuryAccounts(filters?: { type?: string; branch?: string; isActive?: boolean }) {
  const match: Record<string, any> = {};
  if (filters?.type) match.type = filters.type;
  if (filters?.branch) match.branch = new mongoose.Types.ObjectId(filters.branch);
  if (filters?.isActive !== undefined) match.isActive = filters.isActive;
  return TreasuryAccount.find(match).sort({ accountNumber: 1 }).lean();
}

export async function updateTreasuryAccount(id: string, updates: Partial<{
  accountName: string;
  nameAr: string;
  bankName: string;
  bankBranch: string;
  iban: string;
  isActive: boolean;
  isDefault: boolean;
  notes: string;
}>): Promise<ITreasuryAccountDocument> {
  /* Whitelist-merge: protected financial fields (balance, glAccount, branch,
     accountNumber, currency, createdBy) can never be set through this path —
     even if a caller smuggles them into the raw payload. */
  const allowed = ['accountName', 'nameAr', 'bankName', 'bankBranch', 'iban', 'isActive', 'isDefault', 'notes'];
  const set: Record<string, unknown> = {};
  for (const key of allowed) if ((updates as Record<string, unknown>)[key] !== undefined) set[key] = (updates as Record<string, unknown>)[key];
  const account = await TreasuryAccount.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true });
  if (!account) throw new AppError(404, 'الحساب الخزني غير موجود', 'TREASURY_ACCOUNT_NOT_FOUND');
  return account;
}

/* ═══════════════════════════════════════════════════════════════
   TREASURY TRANSFERS
   ═══════════════════════════════════════════════════════════════ */

export async function createTransfer(input: {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  currency?: string;
  transferDate?: Date;
  purpose?: string;
  notes?: string;
  createdBy: string;
}): Promise<ITreasuryTransferDocument> {
  if (input.fromAccountId === input.toAccountId) throw new AppError(400, 'لا يمكن التحويل للحساب نفسه', 'SAME_ACCOUNT_TRANSFER');

  const [fromAcc, toAcc] = await Promise.all([
    getTreasuryAccount(input.fromAccountId),
    getTreasuryAccount(input.toAccountId),
  ]);

  if (fromAcc.balance < input.amount) throw new AppError(400, 'الرصيد غير كافٍ للتحويل', 'INSUFFICIENT_BALANCE');

  const transferNumber = await nextTransferNumber();
  return TreasuryTransfer.create({
    transferNumber,
    fromAccount: fromAcc._id,
    toAccount: toAcc._id,
    amount: round2(input.amount),
    currency: input.currency || fromAcc.currency,
    transferDate: input.transferDate || new Date(),
    purpose: input.purpose,
    notes: input.notes,
    createdBy: new mongoose.Types.ObjectId(input.createdBy),
  });
}

export async function approveTransfer(input: {
  transferId: string;
  approvedBy: string;
}): Promise<ITreasuryTransferDocument> {
  const transfer = await TreasuryTransfer.findById(input.transferId);
  if (!transfer) throw new AppError(404, 'التحويل غير موجود', 'TRANSFER_NOT_FOUND');
  if (transfer.status !== 'pending') throw new AppError(400, 'التحويل ليس قيد الانتظار', 'TRANSFER_NOT_PENDING');

  /* Segregation of duties: the creator of a transfer cannot approve it. */
  if (String(transfer.createdBy) === String(input.approvedBy)) {
    throw new AppError(403, 'لا يمكنك اعتماد تحويل أنشأته بنفسك — يلزم معتمد آخر', 'SELF_APPROVAL_FORBIDDEN');
  }

  return TreasuryTransfer.findByIdAndUpdate(
    input.transferId,
    {
      $set: {
        status: 'approved',
        approvedBy: new mongoose.Types.ObjectId(input.approvedBy),
        approvedAt: new Date(),
      },
    },
    { new: true }
  ) as Promise<ITreasuryTransferDocument>;
}

export async function completeTransfer(input: {
  transferId: string;
  completedBy: string;
  bankReference?: string;
}): Promise<ITreasuryTransferDocument> {
  const transfer = await TreasuryTransfer.findById(input.transferId);
  if (!transfer) throw new AppError(404, 'التحويل غير موجود', 'TRANSFER_NOT_FOUND');
  if (transfer.status !== 'approved') throw new AppError(400, 'التحويل ليس معتمداً', 'TRANSFER_NOT_APPROVED');

  /* Atomic balance step — MongoDB serializes match+modify per document, so
     two racing completions can never both pass the balance guard. */
  const deducted = await TreasuryAccount.updateOne(
    { _id: transfer.fromAccount, balance: { $gte: transfer.amount } },
    { $inc: { balance: -transfer.amount } }
  );
  if (deducted.matchedCount === 0) {
    throw new AppError(400, 'الرصيد غير كافٍ', 'INSUFFICIENT_BALANCE');
  }

  const credited = await TreasuryAccount.updateOne(
    { _id: transfer.toAccount },
    { $inc: { balance: transfer.amount } }
  );
  if (credited.matchedCount === 0) {
    await TreasuryAccount.updateOne({ _id: transfer.fromAccount }, { $inc: { balance: transfer.amount } });
    throw new AppError(404, 'حساب خزني غير موجود', 'TREASURY_ACCOUNT_NOT_FOUND');
  }

  /* Flip guarded on original status — only one racer wins; the loser rolls
     back the balances it just moved. */
  const completed = await TreasuryTransfer.findOneAndUpdate(
    { _id: input.transferId, status: 'approved' },
    {
      $set: {
        status: 'completed',
        completedBy: new mongoose.Types.ObjectId(input.completedBy),
        completedAt: new Date(),
        bankReference: input.bankReference,
      },
    },
    { new: true }
  );
  if (!completed) {
    await TreasuryAccount.updateOne({ _id: transfer.fromAccount }, { $inc: { balance: transfer.amount } });
    await TreasuryAccount.updateOne({ _id: transfer.toAccount }, { $inc: { balance: -transfer.amount } });
    throw new AppError(409, 'تم تنفيذ التحويل بالفعل', 'TRANSFER_ALREADY_COMPLETED');
  }

  return completed as unknown as ITreasuryTransferDocument;
}

export async function cancelTransfer(input: {
  transferId: string;
  cancelledBy: string;
  reason: string;
}): Promise<ITreasuryTransferDocument> {
  const transfer = await TreasuryTransfer.findById(input.transferId);
  if (!transfer) throw new AppError(404, 'التحويل غير موجود', 'TRANSFER_NOT_FOUND');
  if (!['pending', 'approved'].includes(transfer.status))
    throw new AppError(400, 'لا يمكن إلغاء هذا التحويل', 'TRANSFER_CANNOT_CANCEL');

  return TreasuryTransfer.findByIdAndUpdate(
    input.transferId,
    {
      $set: {
        status: 'cancelled',
        cancelledBy: new mongoose.Types.ObjectId(input.cancelledBy),
        cancelledAt: new Date(),
        cancellationReason: input.reason,
      },
    },
    { new: true }
  ) as Promise<ITreasuryTransferDocument>;
}

export async function rejectTransfer(input: {
  transferId: string;
  rejectedBy: string;
  reason: string;
}): Promise<ITreasuryTransferDocument> {
  const transfer = await TreasuryTransfer.findById(input.transferId);
  if (!transfer) throw new AppError(404, 'التحويل غير موجود', 'TRANSFER_NOT_FOUND');
  if (transfer.status !== 'approved') throw new AppError(400, 'التحويل ليس معتمداً', 'TRANSFER_NOT_APPROVED');

  return TreasuryTransfer.findByIdAndUpdate(
    input.transferId,
    {
      $set: {
        status: 'rejected',
        rejectedBy: new mongoose.Types.ObjectId(input.rejectedBy),
        rejectedAt: new Date(),
        rejectionReason: input.reason,
      },
    },
    { new: true }
  ) as Promise<ITreasuryTransferDocument>;
}

export async function getTransfer(id: string): Promise<ITreasuryTransferDocument> {
  const transfer = await TreasuryTransfer.findById(id);
  if (!transfer) throw new AppError(404, 'التحويل غير موجود', 'TRANSFER_NOT_FOUND');
  return transfer;
}

export async function listTransfers(filters?: {
  fromAccountId?: string;
  toAccountId?: string;
  status?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}) {
  const match: Record<string, any> = {};
  if (filters?.fromAccountId) match.fromAccount = new mongoose.Types.ObjectId(filters.fromAccountId);
  if (filters?.toAccountId) match.toAccount = new mongoose.Types.ObjectId(filters.toAccountId);
  if (filters?.status) match.status = filters.status;
  if (filters?.startDate || filters?.endDate) {
    match.transferDate = {};
    if (filters?.startDate) match.transferDate.$gte = filters.startDate;
    if (filters?.endDate) match.transferDate.$lte = filters.endDate;
  }
  const page = filters?.page || 1;
  const limit = filters?.limit || 20;
  const [transfers, total] = await Promise.all([
    TreasuryTransfer.find(match).sort({ transferDate: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('fromAccount', 'accountNumber accountName')
      .populate('toAccount', 'accountNumber accountName')
      .lean(),
    TreasuryTransfer.countDocuments(match),
  ]);
  return { transfers, pagination: paginationMeta(total, page, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   DAILY FINANCIAL CLOSE
   ═══════════════════════════════════════════════════════════════ */

export async function createDailyClose(input: {
  closeDate: Date;
  branch?: string;
  createdBy?: string;
}): Promise<IDailyFinancialCloseDocument> {
  const existing = await DailyFinancialClose.findOne({ closeDate: input.closeDate });
  if (existing) throw new AppError(409, 'الإغلاق اليومي موجود مسبقاً', 'DAILY_CLOSE_EXISTS');

  return DailyFinancialClose.create({
    closeDate: input.closeDate,
    branch: input.branch ? new mongoose.Types.ObjectId(input.branch) : undefined,
    createdBy: input.createdBy ? new mongoose.Types.ObjectId(input.createdBy) : undefined,
  });
}

export async function closeDay(input: {
  closeId: string;
  actualCash: number;
  closedBy: string;
  notes?: string;
}): Promise<IDailyFinancialCloseDocument> {
  const close = await DailyFinancialClose.findById(input.closeId);
  if (!close) throw new AppError(404, 'سجل الإغلاق غير موجود', 'DAILY_CLOSE_NOT_FOUND');
  if (close.status !== 'open') throw new AppError(400, 'سجل الإغلاق ليس مفتوحاً', 'DAILY_CLOSE_NOT_OPEN');

  const startOfDay = new Date(close.closeDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(close.closeDate);
  endOfDay.setHours(23, 59, 59, 999);

  const [totalCollections, totalDeposits, totalTransfersIn, totalTransfersOut, totalPettyIn, totalPettyOut, totalExpenses] = await Promise.all([
    CashMovement.aggregate([
      { $match: { movementType: 'collection', createdAt: { $gte: startOfDay, $lte: endOfDay } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    CashDeposit.aggregate([
      { $match: { depositDate: { $gte: startOfDay, $lte: endOfDay }, status: 'confirmed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    CashMovement.aggregate([
      { $match: { movementType: 'transfer_in', createdAt: { $gte: startOfDay, $lte: endOfDay } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    CashMovement.aggregate([
      { $match: { movementType: 'transfer_out', createdAt: { $gte: startOfDay, $lte: endOfDay } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    CashMovement.aggregate([
      { $match: { movementType: 'adjustment', createdAt: { $gte: startOfDay, $lte: endOfDay } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    CashMovement.aggregate([
      { $match: { movementType: 'petty_cash', createdAt: { $gte: startOfDay, $lte: endOfDay } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    CashMovement.aggregate([
      { $match: { movementType: 'expense_payment', createdAt: { $gte: startOfDay, $lte: endOfDay } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);

  const collections = totalCollections[0]?.total || 0;
  const deposits = totalDeposits[0]?.total || 0;
  const transfersIn = totalTransfersIn[0]?.total || 0;
  const transfersOut = totalTransfersOut[0]?.total || 0;
  const pettyIn = totalPettyIn[0]?.total || 0;
  const pettyOut = totalPettyOut[0]?.total || 0;
  const expenses = totalExpenses[0]?.total || 0;

  const expectedCash = round2(collections + transfersIn + pettyIn - transfersOut - pettyOut - expenses);
  const actual = round2(input.actualCash);
  const variance = round2(actual - expectedCash);

  const exceptions: Array<{ type: string; description: string; amount: number; severity: string }> = [];
  if (Math.abs(variance) > 0.01) {
    exceptions.push({
      type: 'cash_variance',
      description: `فرق نقدي: متوقع ${expectedCash} - فعلي ${actual}`,
      amount: variance,
      severity: Math.abs(variance) > 100 ? 'high' : 'medium',
    });
  }

  return DailyFinancialClose.findByIdAndUpdate(
    input.closeId,
    {
      $set: {
        status: 'closed',
        totalRevenue: round2(collections),
        totalExpenses: round2(expenses),
        totalCollections: round2(collections),
        totalDeposits: round2(deposits),
        totalTransfers: round2(transfersIn + transfersOut),
        pettyCashIn: round2(pettyIn),
        pettyCashOut: round2(pettyOut),
        cashVariance: variance,
        expectedCash,
        actualCash: actual,
        closedBy: new mongoose.Types.ObjectId(input.closedBy),
        closedAt: new Date(),
        exceptions,
        notes: input.notes,
      },
    },
    { new: true }
  ) as Promise<IDailyFinancialCloseDocument>;
}

export async function reviewDailyClose(input: {
  closeId: string;
  reviewedBy: string;
  notes?: string;
}): Promise<IDailyFinancialCloseDocument> {
  const close = await DailyFinancialClose.findById(input.closeId);
  if (!close) throw new AppError(404, 'سجل الإغلاق غير موجود', 'DAILY_CLOSE_NOT_FOUND');
  if (close.status !== 'closed') throw new AppError(400, 'سجل الإغلاق ليس مغلقاً', 'DAILY_CLOSE_NOT_CLOSED');

  return DailyFinancialClose.findByIdAndUpdate(
    input.closeId,
    {
      $set: {
        status: 'reviewed',
        reviewedBy: new mongoose.Types.ObjectId(input.reviewedBy),
        reviewedAt: new Date(),
        reviewNotes: input.notes,
      },
    },
    { new: true }
  ) as Promise<IDailyFinancialCloseDocument>;
}

export async function getDailyClose(id: string): Promise<IDailyFinancialCloseDocument> {
  const close = await DailyFinancialClose.findById(id);
  if (!close) throw new AppError(404, 'سجل الإغلاق غير موجود', 'DAILY_CLOSE_NOT_FOUND');
  return close;
}

export async function listDailyCloses(filters?: { branch?: string; status?: string; startDate?: Date; endDate?: Date; page?: number; limit?: number }) {
  const match: Record<string, any> = {};
  if (filters?.branch) match.branch = new mongoose.Types.ObjectId(filters.branch);
  if (filters?.status) match.status = filters.status;
  if (filters?.startDate || filters?.endDate) {
    match.closeDate = {};
    if (filters?.startDate) match.closeDate.$gte = filters.startDate;
    if (filters?.endDate) match.closeDate.$lte = filters.endDate;
  }
  const page = filters?.page || 1;
  const limit = filters?.limit || 20;
  const [closes, total] = await Promise.all([
    DailyFinancialClose.find(match).sort({ closeDate: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    DailyFinancialClose.countDocuments(match),
  ]);
  return { closes, pagination: paginationMeta(total, page, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   TREASURY DASHBOARD
   ═══════════════════════════════════════════════════════════════ */

export async function getTreasuryDashboard(filters?: { branch?: string; startDate?: Date; endDate?: Date }) {
  const treasuryAccounts = await TreasuryAccount.find({ isActive: true }).lean();
  /* Account balances are Decimal128. Adding one to a number yields NaN, which
     the dashboard then printed as "ليس رقمًا" for the total. */
  const totalBalance = treasuryAccounts.reduce((sum, a) => sum + Number(String(a.balance ?? 0)), 0);

  const match: Record<string, any> = {};
  if (filters?.branch) match.branch = new mongoose.Types.ObjectId(filters.branch);
  if (filters?.startDate || filters?.endDate) {
    match.createdAt = {};
    if (filters?.startDate) match.createdAt.$gte = filters.startDate;
    if (filters?.endDate) match.createdAt.$lte = filters.endDate;
  }

  const [totalDeposits, pendingDeposits, pendingTransfers, openSessions, recentMovements] = await Promise.all([
    CashDeposit.aggregate([
      { $match: { ...match, status: 'confirmed' } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    CashDeposit.countDocuments({ status: 'pending' }),
    TreasuryTransfer.countDocuments({ status: 'pending' }),
    CashierSession.countDocuments({ status: 'open' }),
    CashMovement.find(match).sort({ createdAt: -1 }).limit(10)
      .populate('drawer', 'drawerNumber drawerName')
      .lean(),
  ]);

  return {
    treasuryAccounts: treasuryAccounts.map((a) => ({
      _id: a._id,
      accountNumber: a.accountNumber,
      accountName: a.accountName,
      type: a.type,
      balance: a.balance,
      currency: a.currency,
    })),
    totalBalance,
    totalDeposits: totalDeposits[0]?.total || 0,
    totalDepositCount: totalDeposits[0]?.count || 0,
    pendingDeposits,
    pendingTransfers,
    openSessions,
    recentMovements,
  };
}
