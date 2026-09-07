import { Response, NextFunction } from 'express';
import Expense from '../models/Expense';
import FinancialTransaction from '../models/FinancialTransaction';
import Invoice from '../models/Invoice';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';
import { nextExpenseNumber } from '../services/counterService';
import { round2 } from '../services/billingMath';

/* ============ EXPENSES ============ */

export const getExpenses = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '50', category, from, to } = req.query;
    const query: any = {};
    if (category) query.category = category;
    if (from || to) {
      query.expenseDate = {};
      if (from) query.expenseDate.$gte = new Date(String(from));
      if (to) query.expenseDate.$lte = new Date(String(to));
    }

    const pageNum = Number(page);
    const limitNum = Number(limit);

    const [expenses, total] = await Promise.all([
      Expense.find(query)
        .populate('branch', 'name')
        .populate('department', 'name')
        .sort({ expenseDate: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Expense.countDocuments(query),
    ]);

    res.json({
      success: true,
      expenses,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const createExpense = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    /* Whitelist-merge: only declared user-owned fields are ever persisted.
       Protected workflow/financial fields (status, approvedBy, approvedAt,
       paidBy, paidAt, requestedBy, postedToGl, journalEntry) are unreachable
       even if smuggled into the payload — createdBy is enforced server-side. */
    const allowed = ['title', 'category', 'amount', 'branch', 'department', 'vendor', 'referenceNumber', 'notes', 'description', 'paymentMethod', 'priority', 'taxAmount', 'currency', 'supplier', 'dueDate'];
    const body: Record<string, unknown> = {};
    for (const key of allowed) if ((req.body as Record<string, unknown>)[key] !== undefined) body[key] = (req.body as Record<string, unknown>)[key];

    const amount = round2(Number(body.amount));
    const taxAmount = round2(Number((body.taxAmount as number) ?? 0));
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ success: false, message: 'مبلغ المصروف مطلوب وأكبر من صفر' });
      return;
    }

    const expense = await Expense.create({
      ...body,
      amount,
      taxAmount,
      totalAmount: round2(amount + taxAmount),
      expenseNumber: await nextExpenseNumber(),
      requestedBy: req.user?.id,
      createdBy: req.user?.id,
    });

    // Mirror into the ledger
    await FinancialTransaction.findOneAndUpdate(
      { expense: expense._id },
      {
        type: 'expense',
        amount: expense.amount,
        source: ['salaries'].includes(expense.category as string) ? 'salary' : 'operational',
        expense: expense._id,
        branch: expense.branch,
        department: expense.department,
        transactionDate: expense.createdAt,
        description: expense.title,
        createdBy: req.user?.id,
      },
      { upsert: true }
    );

    await logAudit(req, {
      action: 'finance.create_expense',
      resource: 'Expense',
      resourceId: String(expense._id),
      metadata: { amount: expense.amount, category: expense.category },
    });

    res.status(201).json({ success: true, expense });
  } catch (error) {
    next(error);
  }
};

export const updateExpense = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const allowed = ['title', 'category', 'amount', 'branch', 'department', 'expenseDate', 'vendor', 'referenceNumber', 'notes'];
    const updates: any = {};
    for (const key of allowed) if (req.body[key] !== undefined) updates[key] = req.body[key];

    const expense = await Expense.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!expense) {
      res.status(404).json({ message: 'المصروف غير موجود' });
      return;
    }

    /* Keep the ledger in lockstep with its source document —
       a diverging FinancialTransaction would corrupt every report */
    await FinancialTransaction.findOneAndUpdate(
      { expense: expense._id },
      {
        amount: expense.amount,
        transactionDate: expense.createdAt,
        description: expense.title,
        branch: expense.branch,
        department: expense.department,
      }
    );

    await logAudit(req, {
      action: 'finance.update_expense',
      resource: 'Expense',
      resourceId: String(expense._id),
    });

    res.json({ success: true, expense });
  } catch (error) {
    next(error);
  }
};

export const deleteExpense = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const expense = await Expense.findByIdAndDelete(req.params.id);
    if (!expense) {
      res.status(404).json({ message: 'المصروف غير موجود' });
      return;
    }
    await FinancialTransaction.deleteOne({ expense: expense._id });

    await logAudit(req, {
      action: 'finance.delete_expense',
      resource: 'Expense',
      resourceId: req.params.id,
    });

    res.json({ success: true, message: 'تم حذف المصروف' });
  } catch (error) {
    next(error);
  }
};

/* ============ FINANCIAL REPORTS ============ */

function dateRangeFromQuery(req: AuthRequest): { start: Date; end: Date; groupFormat: 'month' | 'day' | 'year' } {
  const now = new Date();
  const period = String(req.query.period || 'month'); // day | month | year
  let start: Date;
  let end: Date;
  let groupFormat: 'month' | 'day' | 'year';

  if (req.query.from && req.query.to) {
    start = new Date(String(req.query.from));
    end = new Date(String(req.query.to));
    /* Date-only inputs ('2026-08-23') parse to midnight — without this,
       the entire last day is excluded by '$lt: end' and from==to yields
       an empty report. Treat a bare-date 'to' as inclusive end-of-day. */
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) {
      end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
    }
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      // fall back to current month on nonsensical input
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    }
    const days = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
    groupFormat = days <= 62 ? 'day' : 'month';
  } else if (period === 'day') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    groupFormat = 'day';
  } else if (period === 'year') {
    start = new Date(now.getFullYear(), 0, 1);
    end = new Date(now.getFullYear() + 1, 0, 1);
    groupFormat = 'month';
  } else {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    groupFormat = 'day';
  }
  return { start, end, groupFormat };
}

export const getFinanceReport = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { start, end, groupFormat } = dateRangeFromQuery(req);

    await logAudit(req, {
      action: 'finance.report_access',
      resource: 'FinanceReport',
      metadata: { from: start.toISOString(), to: end.toISOString() },
    });

    const groupId =
      groupFormat === 'day'
        ? { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate' } }
        : groupFormat === 'month'
          ? { $dateToString: { format: '%Y-%m', date: '$transactionDate' } }
          : { $year: '$transactionDate' };

    const [revenueByPeriod, expensesByPeriod, byCategory, byDepartment, bySpecialty, byDoctor, totals] =
      await Promise.all([
        FinancialTransaction.aggregate([
          { $match: { type: 'revenue', transactionDate: { $gte: start, $lt: end } } },
          { $group: { _id: groupId, total: { $sum: '$amount' }, count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ]),
        FinancialTransaction.aggregate([
          { $match: { type: 'expense', transactionDate: { $gte: start, $lt: end } } },
          { $group: { _id: groupId, total: { $sum: '$amount' }, count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ]),
        Expense.aggregate([
          { $match: { expenseDate: { $gte: start, $lt: end } } },
          { $group: { _id: '$category', total: { $sum: '$amount' } } },
          { $sort: { total: -1 } },
        ]),
        FinancialTransaction.aggregate([
          { $match: { type: 'revenue', transactionDate: { $gte: start, $lt: end }, department: { $ne: null } } },
          {
            $group: {
              _id: '$department',
              total: { $sum: '$amount' },
              count: { $sum: 1 },
            },
          },
          { $sort: { total: -1 } },
        ]),
        FinancialTransaction.aggregate([
          { $match: { type: 'revenue', transactionDate: { $gte: start, $lt: end }, specialty: { $ne: null } } },
          { $group: { _id: '$specialty', total: { $sum: '$amount' }, count: { $sum: 1 } } },
          { $sort: { total: -1 } },
        ]),
        FinancialTransaction.aggregate([
          { $match: { type: 'revenue', transactionDate: { $gte: start, $lt: end }, doctor: { $ne: null } } },
          { $group: { _id: '$doctor', total: { $sum: '$amount' }, count: { $sum: 1 } } },
          { $sort: { total: -1 } },
          { $limit: 20 },
        ]),
        FinancialTransaction.aggregate([
          { $match: { transactionDate: { $gte: start, $lt: end } } },
          { $group: { _id: '$type', total: { $sum: '$amount' } } },
        ]),
      ]);

    const totalRevenue = totals.find((t) => t._id === 'revenue')?.total || 0;
    const totalExpenses = totals.find((t) => t._id === 'expense')?.total || 0;

    // Populate names for grouped results
    const populateNames = async (rows: any[], ref: string) => {
      const ids = rows.map((r) => r._id).filter(Boolean);
      if (ids.length === 0) return [];
      const Model = (await import(`../models/${ref}`)).default;
      const docs = await Model.find({ _id: { $in: ids } }).select('name').lean();
      return rows.map((r) => ({
        ...r,
        name: docs.find((d: any) => d._id.toString() === String(r._id))?.name || 'غير معروف',
      }));
    };

    const [departmentsNamed, specialtiesNamed, doctorsNamed, collectionsByPeriod, collectionsByMethod, invoiceStatusCounts, billingSummary] =
      await Promise.all([
        populateNames(byDepartment, 'Department'),
        populateNames(bySpecialty, 'Specialty'),
        populateNames(byDoctor, 'Doctor'),
        /* Cash actually collected (Payment domain) — kept separate from revenue.
           Reversals are netted so a corrected collection never double-counts. */
        FinancialTransaction.aggregate([
          {
            $match: {
              type: { $in: ['collection', 'collection_reversal'] },
              transactionDate: { $gte: start, $lt: end },
            },
          },
          {
            $group: {
              _id: groupId,
              total: {
                $sum: {
                  $cond: [{ $eq: ['$type', 'collection_reversal'] }, { $multiply: ['$amount', -1] }, '$amount'],
                },
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ]),
        /* Cash by collection method — from the Payment records themselves */
        (await import('../models/Payment')).default.aggregate([
          { $match: { status: 'completed', receivedAt: { $gte: start, $lt: end } } },
          { $group: { _id: '$method', total: { $sum: '$amount' }, count: { $sum: 1 } } },
          { $sort: { total: -1 } },
        ]),
        Invoice.aggregate([{ $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$total' } } }]),
        /* Billed vs collected vs outstanding for the period's invoices */
        (async () => {
          const [billed] = await Invoice.aggregate([
            {
              $match: {
                createdAt: { $gte: start, $lt: end },
                status: { $in: ['issued', 'partially_paid', 'paid'] },
              },
            },
            {
              $group: {
                _id: null,
                billed: { $sum: '$total' },
                paid: { $sum: '$amountPaid' },
                invoices: { $sum: 1 },
              },
            },
          ]);
          const billedTotal = billed?.billed || 0;
          const collectedOnBilled = billed?.paid || 0;
          return {
            billedRevenue: Math.round(billedTotal * 100) / 100,
            collected: Math.round(collectedOnBilled * 100) / 100,
            outstanding: Math.round((billedTotal - collectedOnBilled) * 100) / 100,
            invoicesCount: billed?.invoices || 0,
          };
        })(),
      ]);

    const statusCount = (s: string) => invoiceStatusCounts.find((r: { _id: string }) => r._id === s);

    res.json({
      success: true,
      report: {
        period: { from: start.toISOString(), to: end.toISOString(), groupFormat },
        summary: {
          totalRevenue,
          totalExpenses,
          netResult: totalRevenue - totalExpenses,
          /* Revenue = charged; Collected = money in hand; Outstanding = gap */
          ...billingSummary,
        },
        revenueByPeriod,
        expensesByPeriod,
        collectionsByPeriod,
        collectionsByMethod: collectionsByMethod.map(
          (r: { _id: string; total: number; count: number }) => ({ method: r._id, total: r.total, count: r.count })
        ),
        invoicesByStatus: {
          draft: statusCount('draft'),
          unpaid: statusCount('issued'),
          partiallyPaid: statusCount('partially_paid'),
          paid: statusCount('paid'),
          cancelled: statusCount('cancelled'),
        },
        expensesByCategory: byCategory,
        revenueByDepartment: departmentsNamed,
        revenueBySpecialty: specialtiesNamed,
        revenueByDoctor: doctorsNamed,
      },
    });
  } catch (error) {
    next(error);
  }
};
