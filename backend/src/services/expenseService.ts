import mongoose from 'mongoose';
import Expense, { IExpenseDocument } from '../models/Expense';
import FinancialTransaction from '../models/FinancialTransaction';
import { nextExpenseNumber } from './counterService';
import { AppError } from './invoiceService';
import { round2 } from './billingMath';

function paginationMeta(total: number, page: number, limit: number) {
  return { total, page, limit, pages: Math.ceil(total / limit) };
}

/* ═══════════════════════════════════════════════════════════════
   EXPENSE CRUD
   ═══════════════════════════════════════════════════════════════ */

export async function createExpense(input: {
  title: string;
  titleAr?: string;
  description?: string;
  category: string;
  amount: number;
  taxAmount?: number;
  currency?: string;
  departmentId?: string;
  branchId?: string;
  supplierId?: string;
  invoiceRef?: string;
  dueDate?: Date;
  paymentMethod?: string;
  priority?: string;
  tags?: string[];
  createdBy: string;
}): Promise<IExpenseDocument> {
  const expenseNumber = await nextExpenseNumber();
  const taxAmount = round2(input.taxAmount || 0);
  const totalAmount = round2(input.amount + taxAmount);

  return Expense.create({
    expenseNumber,
    title: input.title,
    titleAr: input.titleAr,
    description: input.description,
    category: input.category as any,
    amount: round2(input.amount),
    taxAmount,
    totalAmount,
    currency: input.currency || 'SAR',
    department: input.departmentId ? new mongoose.Types.ObjectId(input.departmentId) : undefined,
    branch: input.branchId ? new mongoose.Types.ObjectId(input.branchId) : undefined,
    supplier: input.supplierId ? new mongoose.Types.ObjectId(input.supplierId) : undefined,
    invoiceRef: input.invoiceRef,
    dueDate: input.dueDate,
    paymentMethod: input.paymentMethod || 'cash',
    priority: (input.priority as any) || 'medium',
    status: 'draft',
    requestedBy: new mongoose.Types.ObjectId(input.createdBy),
    tags: input.tags,
    createdBy: new mongoose.Types.ObjectId(input.createdBy),
  });
}

export async function getExpense(id: string): Promise<IExpenseDocument> {
  const expense = await Expense.findById(id);
  if (!expense) throw new AppError(404, 'المصروف غير موجود', 'EXPENSE_NOT_FOUND');
  return expense;
}

export async function listExpenses(filters?: {
  status?: string;
  category?: string;
  departmentId?: string;
  branchId?: string;
  supplierId?: string;
  requestedBy?: string;
  priority?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}) {
  const match: Record<string, any> = {};
  if (filters?.status) match.status = filters.status;
  if (filters?.category) match.category = filters.category;
  if (filters?.departmentId) match.department = new mongoose.Types.ObjectId(filters.departmentId);
  if (filters?.branchId) match.branch = new mongoose.Types.ObjectId(filters.branchId);
  if (filters?.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);
  if (filters?.requestedBy) match.requestedBy = new mongoose.Types.ObjectId(filters.requestedBy);
  if (filters?.priority) match.priority = filters.priority;
  if (filters?.startDate || filters?.endDate) {
    match.createdAt = {};
    if (filters?.startDate) match.createdAt.$gte = filters.startDate;
    if (filters?.endDate) match.createdAt.$lte = filters.endDate;
  }
  const page = filters?.page || 1;
  const limit = filters?.limit || 20;
  const [expenses, total] = await Promise.all([
    Expense.find(match).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('department', 'name')
      .populate('supplier', 'name')
      .populate('requestedBy', 'name email')
      .lean(),
    Expense.countDocuments(match),
  ]);
  return { expenses, pagination: paginationMeta(total, page, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   EXPENSE WORKFLOW
   ═══════════════════════════════════════════════════════════════ */

export async function submitExpense(id: string): Promise<IExpenseDocument> {
  const expense = await getExpense(id);
  if (expense.status !== 'draft') throw new AppError(400, 'المصروف ليس في صيغة مسودة', 'EXPENSE_NOT_DRAFT');

  return Expense.findByIdAndUpdate(
    id,
    { $set: { status: 'pending_approval' } },
    { new: true }
  ) as Promise<IExpenseDocument>;
}

export async function approveExpense(input: {
  expenseId: string;
  approvedBy: string;
}): Promise<IExpenseDocument> {
  const expense = await getExpense(input.expenseId);
  if (expense.status !== 'pending_approval') throw new AppError(400, 'المصروف ليس قيد الاعتماد', 'EXPENSE_NOT_PENDING');

  /* Segregation of duties: whoever requested the spend cannot approve it, so a
     single compromised finance login cannot push its own spending through. */
  if (String(expense.requestedBy) === String(input.approvedBy)) {
    throw new AppError(403, 'لا يمكنك اعتماد مصروف أنشأته بنفسك — يلزم معتمد آخر', 'SELF_APPROVAL_FORBIDDEN');
  }

  return Expense.findByIdAndUpdate(
    input.expenseId,
    {
      $set: {
        status: 'approved',
        approvedBy: new mongoose.Types.ObjectId(input.approvedBy),
        approvedAt: new Date(),
      },
    },
    { new: true }
  ) as Promise<IExpenseDocument>;
}

export async function rejectExpense(input: {
  expenseId: string;
  rejectedBy: string;
  reason: string;
}): Promise<IExpenseDocument> {
  const expense = await getExpense(input.expenseId);
  if (expense.status !== 'pending_approval') throw new AppError(400, 'المصروف ليس قيد الاعتماد', 'EXPENSE_NOT_PENDING');

  return Expense.findByIdAndUpdate(
    input.expenseId,
    {
      $set: {
        status: 'rejected',
        rejectedBy: new mongoose.Types.ObjectId(input.rejectedBy),
        rejectedAt: new Date(),
        rejectionReason: input.reason,
      },
    },
    { new: true }
  ) as Promise<IExpenseDocument>;
}

export async function payExpense(input: {
  expenseId: string;
  paidBy: string;
  paymentReference?: string;
  financialTransactionId?: string;
}): Promise<IExpenseDocument> {
  const expense = await getExpense(input.expenseId);
  if (expense.status !== 'approved') throw new AppError(400, 'المصروف غير معتمد', 'EXPENSE_NOT_APPROVED');

  const updated = await Expense.findByIdAndUpdate(
    input.expenseId,
    {
      $set: {
        status: 'paid',
        paidBy: new mongoose.Types.ObjectId(input.paidBy),
        paidAt: new Date(),
        paymentReference: input.paymentReference,
        financialTransaction: input.financialTransactionId
          ? new mongoose.Types.ObjectId(input.financialTransactionId)
          : undefined,
      },
    },
    { new: true }
  );

  // Create financial transaction record
  await FinancialTransaction.create({
    type: 'expense',
    source: 'expense',
    amount: expense.totalAmount,
    expense: expense._id,
    department: expense.department,
    branch: expense.branch,
    transactionDate: new Date(),
    description: `دفع مصروف ${expense.expenseNumber} - ${expense.title}`,
    createdBy: new mongoose.Types.ObjectId(input.paidBy),
  });

  return updated!;
}

export async function reverseExpense(input: {
  expenseId: string;
  reversedBy: string;
  reason: string;
}): Promise<IExpenseDocument> {
  const expense = await getExpense(input.expenseId);
  if (!['paid', 'approved'].includes(expense.status)) {
    throw new AppError(400, 'لا يمكن استرداد هذا المصروف', 'EXPENSE_CANNOT_REVERSE');
  }

  return Expense.findByIdAndUpdate(
    input.expenseId,
    {
      $set: {
        status: 'reversed',
        reversedBy: new mongoose.Types.ObjectId(input.reversedBy),
        reversedAt: new Date(),
        reversalReason: input.reason,
      },
    },
    { new: true }
  ) as Promise<IExpenseDocument>;
}

/* ═══════════════════════════════════════════════════════════════
   EXPENSE DASHBOARD
   ═══════════════════════════════════════════════════════════════ */

export async function getExpenseDashboard(filters?: { branchId?: string; departmentId?: string; startDate?: Date; endDate?: Date }) {
  const match: Record<string, any> = {};
  if (filters?.branchId) match.branch = new mongoose.Types.ObjectId(filters.branchId);
  if (filters?.departmentId) match.department = new mongoose.Types.ObjectId(filters.departmentId);
  if (filters?.startDate || filters?.endDate) {
    match.createdAt = {};
    if (filters?.startDate) match.createdAt.$gte = filters.startDate;
    if (filters?.endDate) match.createdAt.$lte = filters.endDate;
  }

  const [statusCounts, categoryBreakdown, pendingApproval, overdueExpenses, totalPaid, recentExpenses] = await Promise.all([
    Expense.aggregate([
      { $match: match },
      { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$totalAmount' } } },
    ]),
    Expense.aggregate([
      { $match: { ...match, status: { $ne: 'reversed' } } },
      { $group: { _id: '$category', count: { $sum: 1 }, total: { $sum: '$totalAmount' } } },
      { $sort: { total: -1 } },
    ]),
    Expense.countDocuments({ ...match, status: 'pending_approval' }),
    Expense.countDocuments({ ...match, status: 'pending_approval', dueDate: { $lt: new Date() } }),
    Expense.aggregate([
      { $match: { ...match, status: 'paid' } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    Expense.find(match).sort({ createdAt: -1 }).limit(10)
      .populate('requestedBy', 'name')
      .lean(),
  ]);

  return {
    statusBreakdown: statusCounts,
    categoryBreakdown,
    pendingApproval,
    overdueExpenses,
    totalPaid: totalPaid[0]?.total || 0,
    recentExpenses,
  };
}
