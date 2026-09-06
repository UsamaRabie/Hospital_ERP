import mongoose from 'mongoose';
import SupplierSettlement, { ISupplierSettlementDocument } from '../models/SupplierSettlement';
import FinancialTransaction from '../models/FinancialTransaction';
import { nextSettlementNumber } from './counterService';
import { AppError } from './invoiceService';
import { round2 } from './billingMath';

function paginationMeta(total: number, page: number, limit: number) {
  return { total, page, limit, pages: Math.ceil(total / limit) };
}

/* ═══════════════════════════════════════════════════════════════
   SETTLEMENT CRUD
   ═══════════════════════════════════════════════════════════════ */

export async function createSettlement(input: {
  supplierId: string;
  amount: number;
  currency?: string;
  paymentMethod: string;
  paymentDate?: Date;
  referenceNumber?: string;
  invoiceRefs?: string[];
  goodsReceiptIds?: string[];
  treasuryAccountId?: string;
  notes?: string;
  createdBy: string;
}): Promise<ISupplierSettlementDocument> {
  const settlementNumber = await nextSettlementNumber();

  return SupplierSettlement.create({
    settlementNumber,
    supplier: new mongoose.Types.ObjectId(input.supplierId),
    amount: round2(input.amount),
    currency: input.currency || 'SAR',
    paymentMethod: input.paymentMethod as any,
    paymentDate: input.paymentDate || new Date(),
    referenceNumber: input.referenceNumber,
    invoiceRefs: input.invoiceRefs,
    goodsReceipts: input.goodsReceiptIds?.map((id) => new mongoose.Types.ObjectId(id)),
    treasuryAccount: input.treasuryAccountId ? new mongoose.Types.ObjectId(input.treasuryAccountId) : undefined,
    status: 'draft',
    requestedBy: new mongoose.Types.ObjectId(input.createdBy),
    notes: input.notes,
    createdBy: new mongoose.Types.ObjectId(input.createdBy),
  });
}

export async function getSettlement(id: string): Promise<ISupplierSettlementDocument> {
  const settlement = await SupplierSettlement.findById(id);
  if (!settlement) throw new AppError(404, 'التسوية غير موجودة', 'SETTLEMENT_NOT_FOUND');
  return settlement;
}

export async function listSettlements(filters?: {
  supplierId?: string;
  status?: string;
  paymentMethod?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}) {
  const match: Record<string, any> = {};
  if (filters?.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);
  if (filters?.status) match.status = filters.status;
  if (filters?.paymentMethod) match.paymentMethod = filters.paymentMethod;
  if (filters?.startDate || filters?.endDate) {
    match.paymentDate = {};
    if (filters?.startDate) match.paymentDate.$gte = filters.startDate;
    if (filters?.endDate) match.paymentDate.$lte = filters.endDate;
  }
  const page = filters?.page || 1;
  const limit = filters?.limit || 20;
  const [settlements, total] = await Promise.all([
    SupplierSettlement.find(match).sort({ paymentDate: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('supplier', 'name company')
      .populate('requestedBy', 'name email')
      .lean(),
    SupplierSettlement.countDocuments(match),
  ]);
  return { settlements, pagination: paginationMeta(total, page, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   SETTLEMENT WORKFLOW
   ═══════════════════════════════════════════════════════════════ */

export async function submitSettlement(id: string, userId: string): Promise<ISupplierSettlementDocument> {
  const settlement = await getSettlement(id);
  if (settlement.status !== 'draft') throw new AppError(400, 'التسوية ليست في صيغة مسودة', 'SETTLEMENT_NOT_DRAFT');

  return SupplierSettlement.findByIdAndUpdate(
    id,
    { $set: { status: 'pending_approval' } },
    { new: true }
  ) as Promise<ISupplierSettlementDocument>;
}

export async function approveSettlement(input: {
  settlementId: string;
  approvedBy: string;
}): Promise<ISupplierSettlementDocument> {
  const settlement = await getSettlement(input.settlementId);
  if (settlement.status !== 'pending_approval') throw new AppError(400, 'التسوية ليست قيد الاعتماد', 'SETTLEMENT_NOT_PENDING');

  return SupplierSettlement.findByIdAndUpdate(
    input.settlementId,
    {
      $set: {
        status: 'approved',
        approvedBy: new mongoose.Types.ObjectId(input.approvedBy),
        approvedAt: new Date(),
      },
    },
    { new: true }
  ) as Promise<ISupplierSettlementDocument>;
}

export async function paySettlement(input: {
  settlementId: string;
  paidBy: string;
  financialTransactionId?: string;
}): Promise<ISupplierSettlementDocument> {
  const settlement = await getSettlement(input.settlementId);
  if (settlement.status !== 'approved') throw new AppError(400, 'التسوية غير معتمدة', 'SETTLEMENT_NOT_APPROVED');

  const updated = await SupplierSettlement.findByIdAndUpdate(
    input.settlementId,
    {
      $set: {
        status: 'paid',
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
    source: 'other',
    amount: settlement.amount,
    supplier: settlement.supplier,
    transactionDate: new Date(),
    description: `تسوية مورد ${settlement.settlementNumber}`,
    createdBy: new mongoose.Types.ObjectId(input.paidBy),
  });

  return updated!;
}

export async function cancelSettlement(input: {
  settlementId: string;
  cancelledBy: string;
  reason: string;
}): Promise<ISupplierSettlementDocument> {
  const settlement = await getSettlement(input.settlementId);
  if (['paid', 'cancelled', 'reversed'].includes(settlement.status)) {
    throw new AppError(400, 'لا يمكن إلغاء هذه التسوية', 'SETTLEMENT_CANNOT_CANCEL');
  }

  return SupplierSettlement.findByIdAndUpdate(
    input.settlementId,
    {
      $set: {
        status: 'cancelled',
        cancelledBy: new mongoose.Types.ObjectId(input.cancelledBy),
        cancelledAt: new Date(),
        cancellationReason: input.reason,
      },
    },
    { new: true }
  ) as Promise<ISupplierSettlementDocument>;
}

export async function reverseSettlement(input: {
  settlementId: string;
  reversedBy: string;
  reason: string;
}): Promise<ISupplierSettlementDocument> {
  const settlement = await getSettlement(input.settlementId);
  if (settlement.status !== 'paid') throw new AppError(400, 'يمكن استرداد التسويات المدفوعة فقط', 'SETTLEMENT_NOT_PAID');

  return SupplierSettlement.findByIdAndUpdate(
    input.settlementId,
    {
      $set: {
        status: 'reversed',
        reversedBy: new mongoose.Types.ObjectId(input.reversedBy),
        reversedAt: new Date(),
        reversalReason: input.reason,
      },
    },
    { new: true }
  ) as Promise<ISupplierSettlementDocument>;
}

/* ═══════════════════════════════════════════════════════════════
   PAYABLE AGEING
   ═══════════════════════════════════════════════════════════════ */

export async function getPayableAgeing(filters?: { supplierId?: string; branchId?: string }) {
  const match: Record<string, any> = { status: { $in: ['approved', 'pending_approval'] } };
  if (filters?.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);

  const ageing = await SupplierSettlement.aggregate([
    { $match: match },
    {
      $addFields: {
        daysSincePayment: {
          $divide: [{ $subtract: [new Date(), '$paymentDate'] }, 86400000],
        },
      },
    },
    {
      $group: {
        _id: '$supplier',
        totalPending: { $sum: '$amount' },
        count: { $sum: 1 },
        oldestDays: { $max: '$daysSincePayment' },
        settlements: {
          $push: {
            _id: '$_id',
            settlementNumber: '$settlementNumber',
            amount: '$amount',
            paymentDate: '$paymentDate',
            status: '$status',
            daysSincePayment: '$daysSincePayment',
          },
        },
      },
    },
    {
      $addFields: {
        current: {
          $filter: {
            input: '$settlements',
            cond: { $lte: ['$$this.daysSincePayment', 30] },
          },
        },
        days31to60: {
          $filter: {
            input: '$settlements',
            cond: {
              $and: [{ $gt: ['$$this.daysSincePayment', 30] }, { $lte: ['$$this.daysSincePayment', 60] }],
            },
          },
        },
        days61to90: {
          $filter: {
            input: '$settlements',
            cond: {
              $and: [{ $gt: ['$$this.daysSincePayment', 60] }, { $lte: ['$$this.daysSincePayment', 90] }],
            },
          },
        },
        over90: {
          $filter: {
            input: '$settlements',
            cond: { $gt: ['$$this.daysSincePayment', 90] },
          },
        },
      },
    },
    { $sort: { totalPending: -1 } },
  ]);

  const summary = await SupplierSettlement.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        total: { $sum: '$amount' },
        count: { $sum: 1 },
      },
    },
  ]);

  return {
    summary: summary[0] || { total: 0, count: 0 },
    ageing,
  };
}
