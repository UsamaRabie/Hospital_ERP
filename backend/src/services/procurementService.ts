import mongoose from 'mongoose';
import Supplier from '../models/Supplier';
import PurchaseRequest from '../models/PurchaseRequest';
import PurchaseOrder from '../models/PurchaseOrder';
import GoodsReceipt from '../models/GoodsReceipt';
import FinancialTransaction from '../models/FinancialTransaction';
import Warehouse from '../models/Warehouse';
import { receiveStock, adjustStock } from './inventoryService';
import { AppError } from './invoiceService';
import { round2 } from './billingMath';
import { nextSequence, nextPRNumber, nextPONumber, nextGRNNumber, nextRFQNumber, nextQuotationNumber, nextReturnNumber, nextSupplierInvoiceNumber, nextBudgetNumber, nextEvaluationNumber } from './counterService';
import { logAudit } from './auditService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import RFQ from '../models/RFQ';
import SupplierQuotation from '../models/SupplierQuotation';
import PurchaseReturn from '../models/PurchaseReturn';
import SupplierInvoice from '../models/SupplierInvoice';
import ProcurementBudget from '../models/ProcurementBudget';
import SupplierEvaluation from '../models/SupplierEvaluation';
import * as accountingService from './accountingService';

/* ─── Types ─────────────────────────────────────────────────────────────── */

interface SupplierInput {
  name: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  gstNumber?: string;
  paymentTerms?: string;
  rating?: number;
  isActive?: boolean;
}

interface PRLineInput {
  item: string;
  description?: string;
  quantity: number;
  unitCost: number;
  urgency?: 'routine' | 'urgent' | 'critical';
  notes?: string;
}

interface POLineInput {
  item: string;
  description?: string;
  quantity: number;
  unitCost: number;
  gst?: number;
  notes?: string;
}

interface GRNLineInput {
  poLineId: string;
  batchNumber?: string;
  expiryDate?: string;
  quantityReceived: number;
  quantityAccepted: number;
  quantityRejected: number;
  unitCost: number;
  notes?: string;
  inspectionStatus?: 'pending' | 'accepted' | 'rejected';
}

/* ─── Helpers ───────────────────────────────────────────────────────────── */

const YEAR = new Date().getFullYear();

function validateQuantity(qty: number): void {
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty) || qty > 1e9) {
    throw new AppError(400, 'الكمية يجب أن تكون عددًا صحيحًا موجبًا', 'INVALID_QUANTITY');
  }
}

function validateUnitCost(cost: number): void {
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) {
    throw new AppError(400, 'السعر يجب أن يكون رقمًا موجبًا', 'INVALID_UNIT_COST');
  }
}

async function logProcurementAudit(
  req: any,
  entry: { action: string; resource: string; resourceId?: string; metadata?: Record<string, any> }
): Promise<void> {
  if (!req || !req.user) return;
  try {
    await logAudit(req, entry);
  } catch {
    /* never throw into request path */
  }
}

/* ─── Supplier CRUD ─────────────────────────────────────────────────────── */

export async function createSupplier(input: SupplierInput, req?: any) {
  const name = input.name?.trim();
  if (!name) throw new AppError(400, 'اسم المورد مطلوب');

  const dupFilter: Record<string, any>[] = [];
  if (input.email) dupFilter.push({ email: input.email.toLowerCase() });
  dupFilter.push({ nameNormalized: name.toLowerCase() });

  const duplicate = await Supplier.findOne({ $or: dupFilter });
  if (duplicate) {
    throw new AppError(409, 'يوجد مورد بهذا الاسم أو البريد الإلكتروني بالفعل');
  }

  const seq = await nextSequence(`supplier_${YEAR}`);
  const code = `SUP-${YEAR}-${String(seq).padStart(5, '0')}`;

  const supplier = await Supplier.create({
    code,
    name,
    contactPerson: input.contactPerson,
    email: input.email?.toLowerCase(),
    phone: input.phone,
    address: input.address,
    taxNumber: input.gstNumber,
    isActive: input.isActive ?? true,
  });

  await logProcurementAudit(req, {
    action: 'procurement.supplier_created',
    resource: 'Supplier',
    resourceId: String(supplier._id),
    metadata: { code, name },
  });

  return supplier;
}

export async function listSuppliers(filters: {
  isActive?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};

  if (filters.isActive !== undefined) match.isActive = filters.isActive;
  if (filters.search) {
    const regex = new RegExp(filters.search, 'i');
    match.$or = [
      { name: regex },
      { contactPerson: regex },
      { email: regex },
      { phone: regex },
    ];
  }

  const total = await Supplier.countDocuments(match);
  const data = await Supplier.find(match)
    .sort({ name: 1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  return { data, pagination: paginationMeta(pagination, total) };
}

export async function getSupplier(id: string) {
  const supplier = await Supplier.findById(id).lean();
  if (!supplier) throw new AppError(404, 'المورد غير موجود');
  return supplier;
}

export async function updateSupplier(
  id: string,
  update: Partial<SupplierInput>,
  req?: any
) {
  const supplier = await Supplier.findById(id);
  if (!supplier) throw new AppError(404, 'المورد غير موجود');

  const allowed: (keyof SupplierInput)[] = [
    'name', 'contactPerson', 'email', 'phone', 'address',
    'gstNumber', 'paymentTerms', 'rating', 'isActive',
  ];

  const patch: Record<string, any> = {};
  for (const key of allowed) {
    if (!(key in update)) continue;
    const val = (update as any)[key];
    if (key === 'name') {
      patch.name = val?.trim();
    } else if (key === 'email') {
      patch.email = val?.toLowerCase();
    } else if (key === 'gstNumber') {
      patch.taxNumber = val;
    } else {
      patch[key] = val;
    }
  }

  if (patch.email || patch.name) {
    const or: Record<string, any>[] = [];
    if (patch.email) or.push({ email: patch.email });
    if (patch.name) or.push({ nameNormalized: patch.name.toLowerCase() });

    const dup = await Supplier.findOne({ _id: { $ne: id }, $or: or });
    if (dup) throw new AppError(409, 'يوجد مورد آخر بنفس الاسم أو البريد الإلكتروني');
  }

  Object.assign(supplier, patch);
  await supplier.save();

  await logProcurementAudit(req, {
    action: 'procurement.supplier_updated',
    resource: 'Supplier',
    resourceId: id,
    metadata: { fields: Object.keys(patch) },
  });

  return supplier;
}

export async function toggleSupplierActive(id: string, isActive: boolean, req?: any) {
  const supplier = await Supplier.findByIdAndUpdate(id, { isActive }, { new: true });
  if (!supplier) throw new AppError(404, 'المورد غير موجود');

  await logProcurementAudit(req, {
    action: isActive ? 'procurement.supplier_activated' : 'procurement.supplier_deactivated',
    resource: 'Supplier',
    resourceId: id,
    metadata: { isActive },
  });

  return supplier;
}

export async function getSupplierPerformance(id: string) {
  const supplier = await Supplier.findById(id).lean();
  if (!supplier) throw new AppError(404, 'المورد غير موجود');

  const [stats] = await PurchaseOrder.aggregate([
    {
      $match: {
        supplier: new mongoose.Types.ObjectId(id),
        status: { $in: ['partially_received', 'closed'] },
      },
    },
    {
      $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        totalValue: { $sum: '$totals.total' },
        avgDeliveryDays: {
          $avg: {
            $cond: [
              { $and: ['$issuedAt', '$closedAt'] },
              { $divide: [{ $subtract: ['$closedAt', '$issuedAt'] }, 86400000] },
              null,
            ],
          },
        },
        closedOrders: {
          $sum: { $cond: [{ $eq: ['$status', 'closed'] }, 1, 0] },
        },
      },
    },
  ]);

  return {
    supplier,
    metrics: {
      totalOrders: stats?.totalOrders ?? 0,
      totalValue: round2(stats?.totalValue ?? 0),
      averageDeliveryDays: stats?.avgDeliveryDays != null ? round2(stats.avgDeliveryDays) : null,
      acceptanceRate:
        stats?.totalOrders
          ? round2((stats.closedOrders / stats.totalOrders) * 100)
          : 0,
    },
  };
}

/* ─── Purchase Request lifecycle ─────────────────────────────────────────── */

export async function createPR(input: {
  lines: PRLineInput[];
  requestedBy: string;
  department?: string;
  warehouse: string;
  notes?: string;
}, req?: any) {
  if (!input.lines.length) {
    throw new AppError(400, 'يجب إضافة صنف واحد على الأقل');
  }

  for (const line of input.lines) {
    validateQuantity(line.quantity);
    validateUnitCost(line.unitCost);
  }

  const requestNumber = await nextPRNumber();

  const items = input.lines.map((line) => ({
    inventoryItem: new mongoose.Types.ObjectId(line.item),
    requestedQuantity: line.quantity,
    notes: line.description || line.notes,
  }));

  const pr = await PurchaseRequest.create({
    requestNumber,
    requestedBy: new mongoose.Types.ObjectId(input.requestedBy),
    department: input.department ? new mongoose.Types.ObjectId(input.department) : undefined,
    warehouse: new mongoose.Types.ObjectId(input.warehouse),
    items,
    reason: input.notes,
    status: 'draft',
  });

  await logProcurementAudit(req, {
    action: 'procurement.pr_created',
    resource: 'PurchaseRequest',
    resourceId: String(pr._id),
    metadata: { requestNumber, itemCount: items.length },
  });

  return pr;
}

export async function submitPR(id: string, req?: any) {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError(404, 'طلب الشراء غير موجود');
  if (pr.status !== 'draft') {
    throw new AppError(409, `لا يمكن إرسال طلب بحالة ${pr.status}`, 'INVALID_STATUS_TRANSITION');
  }

  pr.status = 'submitted';
  await pr.save();

  await logProcurementAudit(req, {
    action: 'procurement.pr_submitted',
    resource: 'PurchaseRequest',
    resourceId: id,
    metadata: { requestNumber: pr.requestNumber },
  });

  return pr;
}

export async function approvePR(id: string, approvedBy: string, notes?: string, req?: any) {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError(404, 'طلب الشراء غير موجود');
  if (pr.status !== 'submitted') {
    throw new AppError(409, `لا يمكن الموافقة على طلب بحالة ${pr.status}`, 'INVALID_STATUS_TRANSITION');
  }

  pr.status = 'approved';
  pr.approvedBy = new mongoose.Types.ObjectId(approvedBy);
  pr.approvedAt = new Date();
  await pr.save();

  await logProcurementAudit(req, {
    action: 'procurement.pr_approved',
    resource: 'PurchaseRequest',
    resourceId: id,
    metadata: { requestNumber: pr.requestNumber, approvedBy, notes },
  });

  return pr;
}

export async function rejectPR(id: string, rejectedBy: string, reason: string, req?: any) {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError(404, 'طلب الشراء غير موجود');
  if (pr.status !== 'submitted') {
    throw new AppError(409, `لا يمكن رفض طلب بحالة ${pr.status}`, 'INVALID_STATUS_TRANSITION');
  }

  pr.status = 'rejected';
  pr.rejectionReason = reason;
  await pr.save();

  await logProcurementAudit(req, {
    action: 'procurement.pr_rejected',
    resource: 'PurchaseRequest',
    resourceId: id,
    metadata: { requestNumber: pr.requestNumber, rejectedBy, reason },
  });

  return pr;
}

export async function getPR(id: string) {
  const pr = await PurchaseRequest.findById(id)
    .populate('requestedBy', 'name email')
    .populate('department', 'name')
    .populate('warehouse', 'name code')
    .lean();
  if (!pr) throw new AppError(404, 'طلب الشراء غير موجود');
  return pr;
}

export async function listPRs(filters: {
  status?: string;
  requestedBy?: string;
  page?: number;
  limit?: number;
}) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};

  if (filters.status) match.status = filters.status;
  if (filters.requestedBy) match.requestedBy = new mongoose.Types.ObjectId(filters.requestedBy);

  const total = await PurchaseRequest.countDocuments(match);
  const data = await PurchaseRequest.find(match)
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .populate('requestedBy', 'name email')
    .lean();

  return { data, pagination: paginationMeta(pagination, total) };
}

/* ─── Purchase Order lifecycle ───────────────────────────────────────────── */



/** Re-derive a budget's commitment from the orders that exist right now.
 *  Issued and partially received orders hold a commitment, fully closed orders
 *  are real spend, and drafts or cancelled orders hold nothing. Used after a
 *  bulk import (the demo seed creates its orders before the budget) and
 *  available for repairing a drifted budget. */
export async function reconcileBudgetCommitments(req?: any, budgetId?: string) {
  const budget = budgetId
    ? await ProcurementBudget.findById(budgetId)
    : await ProcurementBudget.findOne({ status: 'active' }).sort({ createdAt: -1 });
  if (!budget) return null;

  const orders = await PurchaseOrder.find({
    status: { $in: ['issued', 'partially_received', 'closed'] },
  })
    .select('poNumber totals status')
    .lean();

  let committedAmount = 0;
  let spentAmount = 0;
  for (const po of orders as any[]) {
    const amount = round2(Number(po?.totals?.total || 0));
    if (po.status === 'closed') spentAmount = round2(spentAmount + amount);
    else committedAmount = round2(committedAmount + amount);
  }

  await ProcurementBudget.updateOne(
    { _id: budget._id },
    { $set: { committedAmount, spentAmount } }
  );
  await logProcurementAudit(req, {
    action: 'procurement.budget_reconciled',
    resource: 'ProcurementBudget',
    resourceId: String(budget._id),
    metadata: { orders: orders.length, committedAmount, spentAmount },
  });
  return { orders: orders.length, committedAmount, spentAmount };
}

/* ─── Budget commitment ────────────────────────────────────────────────────
   A purchase order spends money the department already set aside. Issuing the
   order commits its total against that department's active budget, cancelling
   it releases the commitment, and closing a fully received order turns the
   commitment into actual spend. Without this the budget screen showed a full
   allocation next to orders that had already been placed. */
async function budgetForPO(po: { request?: unknown }) {
  const query: Record<string, unknown> = { status: 'active' };
  if (po.request) {
    const pr = await PurchaseRequest.findById(po.request as string).select('department branch').lean();
    if (pr?.department) query.department = pr.department;
    if (pr?.branch) query.branch = pr.branch;
  }
  const exact = await ProcurementBudget.findOne(query);
  if (exact) return exact;
  /* fall back to any active budget: the hospital runs one fiscal-year budget
     per branch, and an order must not escape it just because it has no PR */
  return ProcurementBudget.findOne({ status: 'active' }).sort({ createdAt: -1 });
}

async function moveBudget(po: any, from: 'committedAmount' | 'spentAmount' | null, to: 'committedAmount' | 'spentAmount' | null, req?: any) {
  const budget = await budgetForPO(po);
  const amount = round2(Number(po.totals?.total || 0));
  if (!budget || !amount) return null;

  const current = {
    committedAmount: round2(Number(budget.committedAmount || 0)),
    spentAmount: round2(Number(budget.spentAmount || 0)),
  };
  const next = { ...current };
  if (from) next[from] = round2(Math.max(current[from] - amount, 0));
  if (to) next[to] = round2(current[to] + amount);

  await ProcurementBudget.updateOne(
    { _id: budget._id },
    { $set: { committedAmount: next.committedAmount, spentAmount: next.spentAmount } }
  );

  const allocated = round2(Number(budget.allocatedAmount || 0));
  const overBudget = allocated > 0 && next.committedAmount + next.spentAmount > allocated;
  await logProcurementAudit(req, {
    action: 'procurement.budget_updated',
    resource: 'ProcurementBudget',
    resourceId: String(budget._id),
    metadata: {
      poNumber: po.poNumber,
      amount,
      releasedFrom: from,
      movedTo: to,
      committedAmount: next.committedAmount,
      spentAmount: next.spentAmount,
      overBudget,
    },
  });
  return { committedAmount: next.committedAmount, spentAmount: next.spentAmount, overBudget };
}

export async function createPO(input: {
  supplierId: string;
  lines: POLineInput[];
  requestedBy: string;
  warehouse: string;
  notes?: string;
  expectedDeliveryDate?: string;
  prId?: string;
}, req?: any) {
  if (!input.lines.length) {
    throw new AppError(400, 'يجب إضافة صنف واحد على الأقل');
  }

  const supplier = await Supplier.findById(input.supplierId);
  if (!supplier) throw new AppError(404, 'المورد غير موجود');
  if (!supplier.isActive) {
    throw new AppError(400, 'المورد غير نشط', 'SUPPLIER_INACTIVE');
  }

  for (const line of input.lines) {
    validateQuantity(line.quantity);
    validateUnitCost(line.unitCost);
  }

  const poNumber = await nextPONumber();

  const lineData = input.lines.map((line) => {
    const baseAmount = round2(line.unitCost * line.quantity);
    const gstPercent = line.gst ?? 0;
    const gstAmount = round2(baseAmount * (gstPercent / 100));
    const lineTotal = round2(baseAmount + gstAmount);
    return {
      item: new mongoose.Types.ObjectId(line.item),
      orderedQuantity: line.quantity,
      receivedQuantity: 0,
      unitCost: line.unitCost,
      taxPercent: gstPercent,
      lineTotal,
      baseAmount,
      gstAmount,
    };
  });

  const items = lineData.map(({ baseAmount: _b, gstAmount: _g, ...rest }) => rest);
  const subtotal = round2(lineData.reduce((s, l) => s + l.baseAmount, 0));
  const gstTotal = round2(lineData.reduce((s, l) => s + l.gstAmount, 0));
  const total = round2(subtotal + gstTotal);

  const po = await PurchaseOrder.create({
    poNumber,
    supplier: new mongoose.Types.ObjectId(input.supplierId),
    warehouse: new mongoose.Types.ObjectId(input.warehouse),
    request: input.prId ? new mongoose.Types.ObjectId(input.prId) : undefined,
    items,
    totals: { subtotal, taxTotal: gstTotal, total },
    status: 'draft',
    notes: input.notes,
    createdBy: new mongoose.Types.ObjectId(input.requestedBy),
  });

  await logProcurementAudit(req, {
    action: 'procurement.po_created',
    resource: 'PurchaseOrder',
    resourceId: String(po._id),
    metadata: { poNumber, supplierId: input.supplierId, total },
  });

  return po;
}

export async function issuePO(id: string, issuedBy: string, req?: any) {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError(404, 'أمر الشراء غير موجود');
  if (po.status !== 'draft') {
    throw new AppError(409, `لا يمكن إصدار أمر شراء بحالة ${po.status}`, 'INVALID_STATUS_TRANSITION');
  }

  po.status = 'issued';
  po.issuedAt = new Date();
  await po.save();

  /* the money is now committed to this order */
  await moveBudget(po, null, 'committedAmount', req);

  await logProcurementAudit(req, {
    action: 'procurement.po_issued',
    resource: 'PurchaseOrder',
    resourceId: id,
    metadata: { poNumber: po.poNumber, issuedBy },
  });

  return po;
}

export async function cancelPO(id: string, cancelledBy: string, reason: string, req?: any) {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError(404, 'أمر الشراء غير موجود');
  if (!['draft', 'issued'].includes(po.status)) {
    throw new AppError(409, `لا يمكن إلغاء أمر شراء بحالة ${po.status}`, 'INVALID_STATUS_TRANSITION');
  }

  const hasGRN = await GoodsReceipt.exists({
    purchaseOrder: po._id,
    status: { $ne: 'cancelled' },
  });
  if (hasGRN) {
    throw new AppError(409, 'لا يمكن إلغاء أمر شراء تم استلام بضاعة منه', 'CANNOT_CANCEL_RECEIVED_PO');
  }

  const wasCommitted = po.status === 'issued';
  po.status = 'cancelled';
  await po.save();

  /* an order that never reached the supplier had not committed anything */
  if (wasCommitted) await moveBudget(po, 'committedAmount', null, req);

  await logProcurementAudit(req, {
    action: 'procurement.po_cancelled',
    resource: 'PurchaseOrder',
    resourceId: id,
    metadata: { poNumber: po.poNumber, cancelledBy, reason },
  });

  return po;
}

export async function closePO(id: string, req?: any) {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError(404, 'أمر الشراء غير موجود');
  if (po.status !== 'partially_received') {
    throw new AppError(409, `لا يمكن إغلاق أمر شراء بحالة ${po.status}`, 'INVALID_STATUS_TRANSITION');
  }

  const allFullyReceived = po.items.every(
    (line) => line.receivedQuantity >= line.orderedQuantity
  );
  if (!allFullyReceived) {
    throw new AppError(409, 'لم يتم استلام جميع البنود بعد', 'CANNOT_CLOSE');
  }

  po.status = 'closed';
  po.closedAt = new Date();
  await po.save();

  /* fully received: the commitment becomes real spend */
  await moveBudget(po, 'committedAmount', 'spentAmount', req);

  await logProcurementAudit(req, {
    action: 'procurement.po_closed',
    resource: 'PurchaseOrder',
    resourceId: id,
    metadata: { poNumber: po.poNumber },
  });

  return po;
}

export async function getPO(id: string) {
  const po = await PurchaseOrder.findById(id)
    .populate('supplier', 'name email phone')
    .populate('warehouse', 'name code')
    .populate('createdBy', 'name email')
    .lean();
  if (!po) throw new AppError(404, 'أمر الشراء غير موجود');
  return po;
}

export async function listPOs(filters: {
  status?: string;
  supplierId?: string;
  page?: number;
  limit?: number;
}) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};

  if (filters.status) match.status = filters.status;
  if (filters.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);

  const total = await PurchaseOrder.countDocuments(match);
  const data = await PurchaseOrder.find(match)
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .populate('supplier', 'name')
    .lean();

  return { data, pagination: paginationMeta(pagination, total) };
}

/* ─── Goods Receipt lifecycle ────────────────────────────────────────────── */

export async function createGRN(input: {
  poId: string;
  lines: GRNLineInput[];
  receivedBy: string;
  notes?: string;
}, req?: any) {
  if (!input.lines.length) {
    throw new AppError(400, 'يجب إضافة صنف واحد على الأقل');
  }

  const po = await PurchaseOrder.findById(input.poId);
  if (!po) throw new AppError(404, 'أمر الشراء غير موجود');
  if (!['issued', 'partially_received'].includes(po.status)) {
    throw new AppError(409, `لا يمكن إنشاء استلام على أمر بحالة ${po.status}`);
  }

  for (const line of input.lines) {
    const poLineIdx = parseInt(line.poLineId, 10);
    if (isNaN(poLineIdx) || poLineIdx < 0 || poLineIdx >= po.items.length) {
      throw new AppError(400, `معرف بند أمر الشراء غير صالح: ${line.poLineId}`);
    }
    validateQuantity(line.quantityReceived);
    validateUnitCost(line.unitCost);

    if (line.quantityAccepted + line.quantityRejected !== line.quantityReceived) {
      throw new AppError(
        400,
        'الكمية المستلمة يجب أن تساوي المقبولة + المرفوضة',
        'QUANTITY_MISMATCH'
      );
    }

    const poLine = po.items[poLineIdx];
    const remaining = poLine.orderedQuantity - poLine.receivedQuantity;
    if (line.quantityReceived > remaining) {
      throw new AppError(
        400,
        `الكمية المطلوبة (${line.quantityReceived}) تتجاوز المتبقي (${remaining}) للبند ${poLineIdx + 1}`,
        'QUANTITY_EXCEEDS_REMAINING'
      );
    }
  }

  const receiptNumber = await nextGRNNumber();

  const lines = input.lines.map((line) => {
    const poLine = po.items[parseInt(line.poLineId, 10)];
    return {
      item: poLine.item,
      quantityReceived: line.quantityReceived,
      quantityRejected: line.quantityRejected,
      rejectionReason: line.quantityRejected > 0 ? line.notes : undefined,
      batchNumber: line.batchNumber || 'STD',
      expiryDate: line.expiryDate ? new Date(line.expiryDate) : undefined,
      unitCost: line.unitCost,
    };
  });

  const receivedValue = round2(
    input.lines.reduce((sum, l) => sum + round2(l.quantityAccepted * l.unitCost), 0)
  );

  const grn = await GoodsReceipt.create({
    receiptNumber,
    purchaseOrder: po._id,
    warehouse: po.warehouse,
    supplier: po.supplier,
    status: 'draft',
    lines,
  });

  await logProcurementAudit(req, {
    action: 'procurement.grn_created',
    resource: 'GoodsReceipt',
    resourceId: String(grn._id),
    metadata: { receiptNumber, poId: input.poId, receivedValue },
  });

  return grn;
}

export async function postGRN(id: string, postedBy: string, req?: any) {
  const grn = await GoodsReceipt.findById(id);
  if (!grn) throw new AppError(404, 'استلام البضاعة غير موجود');
  if (grn.status !== 'draft') {
    throw new AppError(409, `لا يمكن نشر استلام بحالة ${grn.status}`, 'INVALID_STATUS_TRANSITION');
  }

  const po = await PurchaseOrder.findById(grn.purchaseOrder);
  if (!po) throw new AppError(404, 'أمر الشراء المرتبط غير موجود');

  /* ── receiveStock for each line with accepted quantity ── */
  for (const line of grn.lines) {
    const qtyAccepted = line.quantityReceived - line.quantityRejected;
    if (qtyAccepted > 0) {
      let warehouseId = String(grn.warehouse);
      if (!warehouseId) {
        const fallback = await Warehouse.findOne({ isActive: true }).lean();
        if (!fallback) {
          throw new AppError(500, 'لا يوجد مستودع نشط لاستلام البضاعة', 'NO_ACTIVE_WAREHOUSE');
        }
        warehouseId = String(fallback._id);
      }

      await receiveStock({
        type: 'RECEIPT',
        item: String(line.item),
        warehouse: warehouseId,
        batchNumber: line.batchNumber,
        expiryDate: line.expiryDate ? line.expiryDate.toISOString() : undefined,
        quantity: qtyAccepted,
        unitCost: line.unitCost,
        referenceType: 'GoodsReceipt',
        referenceId: String(grn._id),
        performedBy: postedBy,
      });
    }
  }

  /* ── update PO line received quantities ── */
  for (const grnLine of grn.lines) {
    const poLine = po.items.find(
      (pl) =>
        String(pl.item) === String(grnLine.item) &&
        pl.receivedQuantity < pl.orderedQuantity
    );
    if (poLine) {
      poLine.receivedQuantity += grnLine.quantityReceived;
    }
  }

  /* ── derive PO status ── */
  const allFullyReceived = po.items.every(
    (line) => line.receivedQuantity >= line.orderedQuantity
  );
  const anyReceived = po.items.some((line) => line.receivedQuantity > 0);

  /* A receipt that completes the order closes it here, not through closePO, so
     the budget move closePO performs has to happen on this path too: otherwise
     the commitment stays on the budget forever and the spend is never recorded. */
  const closesNow = allFullyReceived && po.status !== 'closed';
  if (allFullyReceived) {
    po.status = 'closed';
    po.closedAt = po.closedAt || new Date();
  } else if (anyReceived) {
    po.status = 'partially_received';
  }
  await po.save();

  if (closesNow) {
    await moveBudget(po, 'committedAmount', 'spentAmount', req);
  }

  /* ── financial transaction (idempotent via unique sparse index) ── */
  const receivedValue = round2(
    grn.lines.reduce((sum, l) => {
      const accepted = l.quantityReceived - l.quantityRejected;
      return sum + round2(accepted * l.unitCost);
    }, 0)
  );

  if (receivedValue > 0) {
    await FinancialTransaction.create({
      type: 'expense',
      source: 'inventory_purchase',
      goodsReceipt: grn._id,
      amount: receivedValue,
      transactionDate: new Date(),
      description: `استلام بضاعة ${grn.receiptNumber}`,
      createdBy: new mongoose.Types.ObjectId(postedBy),
    });
  }

  grn.status = 'posted';
  grn.postedAt = new Date();
  grn.postedBy = new mongoose.Types.ObjectId(postedBy);
  await grn.save();

  await logProcurementAudit(req, {
    action: 'procurement.grn_posted',
    resource: 'GoodsReceipt',
    resourceId: id,
    metadata: { receiptNumber: grn.receiptNumber, receivedValue, postedBy },
  });

  return grn;
}

export async function cancelGRN(id: string, cancelledBy: string, reason: string, req?: any) {
  const grn = await GoodsReceipt.findById(id);
  if (!grn) throw new AppError(404, 'استلام البضاعة غير موجود');
  if (grn.status !== 'draft') {
    throw new AppError(
      409,
      'لا يمكن إلغاء استلام تم نشره — يجب استخدام حركة مرتجع',
      'CANNOT_CANCEL_POSTED_GRN'
    );
  }

  grn.status = 'cancelled';
  grn.cancelledAt = new Date();
  grn.cancelledBy = new mongoose.Types.ObjectId(cancelledBy);
  grn.cancelReason = reason;
  await grn.save();

  await logProcurementAudit(req, {
    action: 'procurement.grn_cancelled',
    resource: 'GoodsReceipt',
    resourceId: id,
    metadata: { receiptNumber: grn.receiptNumber, cancelledBy, reason },
  });

  return grn;
}

export async function getGRN(id: string) {
  const grn = await GoodsReceipt.findById(id)
    .populate('purchaseOrder', 'poNumber')
    .populate('warehouse', 'name code')
    .populate('supplier', 'name')
    .lean();
  if (!grn) throw new AppError(404, 'استلام البضاعة غير موجود');
  return grn;
}

export async function listGRNs(filters: {
  poId?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};

  if (filters.poId) match.purchaseOrder = new mongoose.Types.ObjectId(filters.poId);
  if (filters.status) match.status = filters.status;

  const total = await GoodsReceipt.countDocuments(match);
  const data = await GoodsReceipt.find(match)
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .populate('purchaseOrder', 'poNumber')
    .lean();

  return { data, pagination: paginationMeta(pagination, total) };
}

/* ─── RFQ lifecycle ───────────────────────────────────────────────────────── */

export async function createRFQ(input: {
  title: string;
  description?: string;
  purchaseRequestIds?: string[];
  branch?: string;
  department?: string;
  responseDeadline: string;
  items: Array<{ inventoryItem: string; description?: string; quantity: number; unit: string; targetPrice?: number }>;
  supplierIds?: string[];
}, req?: any) {
  if (!input.items.length) throw new AppError(400, 'يجب إضافة صنف واحد على الأقل');
  for (const item of input.items) validateQuantity(item.quantity);
  if (!input.responseDeadline) throw new AppError(400, 'موعد الاستجابة مطلوب');

  const rfqNumber = await nextRFQNumber();
  const suppliers = (input.supplierIds || []).map(sid => ({
    supplier: new mongoose.Types.ObjectId(sid), invitedAt: new Date(), status: 'invited' as const,
  }));
  const items = input.items.map(item => ({
    inventoryItem: new mongoose.Types.ObjectId(item.inventoryItem),
    description: item.description, quantity: item.quantity, unit: item.unit, targetPrice: item.targetPrice,
  }));

  const rfq = await RFQ.create({
    rfqNumber,
    purchaseRequests: (input.purchaseRequestIds || []).map(id => new mongoose.Types.ObjectId(id)),
    branch: input.branch ? new mongoose.Types.ObjectId(input.branch) : undefined,
    department: input.department ? new mongoose.Types.ObjectId(input.department) : undefined,
    title: input.title, description: input.description,
    responseDeadline: new Date(input.responseDeadline),
    suppliers, items,
    createdBy: new mongoose.Types.ObjectId(req?.user?.id),
  });

  await logProcurementAudit(req, { action: 'procurement.rfq_created', resource: 'RFQ', resourceId: String(rfq._id), metadata: { rfqNumber } });
  return rfq;
}

export async function getRFQ(id: string) {
  const rfq = await RFQ.findById(id)
    .populate('purchaseRequests', 'requestNumber')
    .populate('suppliers.supplier', 'name email phone')
    .populate('items.inventoryItem', 'name code unit')
    .populate('createdBy', 'name email')
    .populate('selectedSupplier', 'name')
    .lean();
  if (!rfq) throw new AppError(404, 'طلب عرض الأسعار غير موجود');
  return rfq;
}

export async function listRFQs(filters: { status?: string; branch?: string; page?: number; limit?: number }) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};
  if (filters.status) match.status = filters.status;
  if (filters.branch) match.branch = new mongoose.Types.ObjectId(filters.branch);
  const total = await RFQ.countDocuments(match);
  const data = await RFQ.find(match).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).populate('suppliers.supplier', 'name').lean();
  return { data, pagination: paginationMeta(pagination, total) };
}

export async function issueRFQ(id: string, req?: any) {
  const rfq = await RFQ.findById(id);
  if (!rfq) throw new AppError(404, 'طلب عرض الأسعار غير موجود');
  if (rfq.status !== 'draft') throw new AppError(409, `لا يمكن إصدار طلب بحالة ${rfq.status}`, 'INVALID_STATUS_TRANSITION');
  if (rfq.suppliers.length === 0) throw new AppError(400, 'يجب إضافة مورد واحد على الأقل', 'NO_SUPPLIERS');
  rfq.status = 'issued'; rfq.issueDate = new Date();
  await rfq.save();
  await logProcurementAudit(req, { action: 'procurement.rfq_issued', resource: 'RFQ', resourceId: id, metadata: { rfqNumber: rfq.rfqNumber } });
  return rfq;
}

export async function cancelRFQ(id: string, reason: string, req?: any) {
  const rfq = await RFQ.findById(id);
  if (!rfq) throw new AppError(404, 'طلب عرض الأسعار غير موجود');
  if (!['draft', 'issued'].includes(rfq.status)) throw new AppError(409, `لا يمكن إلغاء طلب بحالة ${rfq.status}`, 'INVALID_STATUS_TRANSITION');
  rfq.status = 'cancelled'; rfq.cancelledBy = new mongoose.Types.ObjectId(req?.user?.id);
  rfq.cancelledAt = new Date(); rfq.cancellationReason = reason;
  await rfq.save();
  await logProcurementAudit(req, { action: 'procurement.rfq_cancelled', resource: 'RFQ', resourceId: id, metadata: { rfqNumber: rfq.rfqNumber, reason } });
  return rfq;
}

export async function addSupplierToRFQ(id: string, supplierId: string, req?: any) {
  const rfq = await RFQ.findById(id);
  if (!rfq) throw new AppError(404, 'طلب عرض الأسعار غير موجود');
  if (!['draft', 'issued'].includes(rfq.status)) throw new AppError(409, 'لا يمكن إضافة موردين لطلب غير نشط');
  if (rfq.suppliers.some(s => String(s.supplier) === supplierId)) throw new AppError(409, 'هذا المورد مضاف بالفعل', 'RFQ_SUPPLIER_ALREADY_ADDED');
  rfq.suppliers.push({ supplier: new mongoose.Types.ObjectId(supplierId), invitedAt: new Date(), status: 'invited' } as any);
  await rfq.save();
  await logProcurementAudit(req, { action: 'procurement.rfq_supplier_added', resource: 'RFQ', resourceId: id, metadata: { supplierId } });
  return rfq;
}

export async function removeSupplierFromRFQ(id: string, supplierId: string, req?: any) {
  const rfq = await RFQ.findById(id);
  if (!rfq) throw new AppError(404, 'طلب عرض الأسعار غير موجود');
  if (!['draft', 'issued'].includes(rfq.status)) throw new AppError(409, 'لا يمكن حذف موردين من طلب غير نشط');
  rfq.suppliers = rfq.suppliers.filter(s => String(s.supplier) !== supplierId) as any;
  await rfq.save();
  await logProcurementAudit(req, { action: 'procurement.rfq_supplier_removed', resource: 'RFQ', resourceId: id, metadata: { supplierId } });
  return rfq;
}

/* ─── Supplier Quotation lifecycle ────────────────────────────────────────── */

export async function createSupplierQuotation(input: {
  rfqId: string; supplierId: string; validUntil: string;
  items: Array<{ inventoryItem: string; description?: string; quantity: number; unit: string; unitPrice: number; discount?: number; taxRate?: number; availableQuantity?: number; leadTimeDays?: number }>;
  paymentTerms?: string; deliveryTerms?: string; leadTimeDays?: number; warrantyTerms?: string; shippingAmount?: number; notes?: string;
}, req?: any) {
  const rfq = await RFQ.findById(input.rfqId);
  if (!rfq) throw new AppError(404, 'طلب عرض الأسعار غير موجود');
  const existing = await SupplierQuotation.findOne({ rfq: input.rfqId, supplier: input.supplierId, status: { $nin: ['rejected', 'expired'] } });
  if (existing) throw new AppError(409, 'يوجد عرض أسعار نشط بالفعل', 'DUPLICATE_SUPPLIER_QUOTATION');
  if (!input.items.length) throw new AppError(400, 'يجب إضافة صنف واحد على الأقل');

  const quotationNumber = await nextQuotationNumber();
  const items = input.items.map(item => {
    const base = round2(item.unitPrice * item.quantity);
    const discount = round2(item.discount || 0);
    const taxable = base - discount;
    const taxRate = item.taxRate || 0;
    const taxAmount = round2(taxable * (taxRate / 100));
    const lineTotal = round2(taxable + taxAmount);
    return { inventoryItem: new mongoose.Types.ObjectId(item.inventoryItem), description: item.description, quantity: item.quantity, unit: item.unit, unitPrice: item.unitPrice, discount, taxRate, taxAmount, lineTotal, availableQuantity: item.availableQuantity, leadTimeDays: item.leadTimeDays };
  });

  const subtotal = round2(items.reduce((s, i) => s + i.lineTotal, 0));
  const taxAmount = round2(items.reduce((s, i) => s + i.taxAmount, 0));
  const shipping = round2(input.shippingAmount || 0);
  const totalAmount = round2(subtotal + shipping);

  const quotation = await SupplierQuotation.create({
    quotationNumber, rfq: new mongoose.Types.ObjectId(input.rfqId), supplier: new mongoose.Types.ObjectId(input.supplierId),
    validUntil: new Date(input.validUntil), items, subtotal, taxAmount, shippingAmount: shipping, totalAmount,
    paymentTerms: input.paymentTerms, deliveryTerms: input.deliveryTerms, leadTimeDays: input.leadTimeDays,
    warrantyTerms: input.warrantyTerms, notes: input.notes, createdBy: new mongoose.Types.ObjectId(req?.user?.id),
  });
  await logProcurementAudit(req, { action: 'procurement.quotation_created', resource: 'SupplierQuotation', resourceId: String(quotation._id), metadata: { quotationNumber, totalAmount } });
  return quotation;
}

export async function getSupplierQuotation(id: string) {
  const q = await SupplierQuotation.findById(id).populate('rfq', 'rfqNumber title').populate('supplier', 'name email phone').populate('items.inventoryItem', 'name code unit').populate('createdBy', 'name email').lean();
  if (!q) throw new AppError(404, 'عرض الأسعار غير موجود');
  return q;
}

export async function listSupplierQuotations(filters: { rfqId?: string; supplierId?: string; status?: string; page?: number; limit?: number }) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};
  if (filters.rfqId) match.rfq = new mongoose.Types.ObjectId(filters.rfqId);
  if (filters.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);
  if (filters.status) match.status = filters.status;
  const total = await SupplierQuotation.countDocuments(match);
  const data = await SupplierQuotation.find(match).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).populate('supplier', 'name').populate('rfq', 'rfqNumber title').lean();
  return { data, pagination: paginationMeta(pagination, total) };
}

export async function submitSupplierQuotation(id: string, req?: any) {
  const q = await SupplierQuotation.findById(id);
  if (!q) throw new AppError(404, 'عرض الأسعار غير موجود');
  if (q.status !== 'draft') throw new AppError(409, `لا يمكن إرسال عرض بحالة ${q.status}`, 'INVALID_STATUS_TRANSITION');
  q.status = 'submitted'; q.submittedBy = new mongoose.Types.ObjectId(req?.user?.id);
  await q.save();
  await RFQ.updateOne({ _id: q.rfq, 'suppliers.supplier': q.supplier }, { $set: { 'suppliers.$.status': 'responded', 'suppliers.$.respondedAt': new Date() } });
  await logProcurementAudit(req, { action: 'procurement.quotation_submitted', resource: 'SupplierQuotation', resourceId: id, metadata: { quotationNumber: q.quotationNumber } });
  return q;
}

export async function selectSupplierQuotation(id: string, req?: any) {
  const q = await SupplierQuotation.findById(id);
  if (!q) throw new AppError(404, 'عرض الأسعار غير موجود');
  if (q.status !== 'submitted') throw new AppError(409, `لا يمكن اختيار عرض بحالة ${q.status}`, 'INVALID_STATUS_TRANSITION');
  if (q.validUntil < new Date()) { q.status = 'expired' as any; await q.save(); throw new AppError(400, 'عرض الأسعار منتهي الصلاحية', 'QUOTATION_EXPIRED'); }
  await SupplierQuotation.updateMany({ rfq: q.rfq, _id: { $ne: q._id }, status: 'submitted' }, { $set: { status: 'rejected' } });
  q.status = 'selected'; q.selectedBy = new mongoose.Types.ObjectId(req?.user?.id); q.selectedAt = new Date();
  await q.save();
  await RFQ.findByIdAndUpdate(q.rfq, { status: 'awarded', selectedSupplier: q.supplier, selectedQuotation: q._id, awardedBy: new mongoose.Types.ObjectId(req?.user?.id), awardedAt: new Date(), comparisonStatus: 'ready' });
  await logProcurementAudit(req, { action: 'procurement.quotation_selected', resource: 'SupplierQuotation', resourceId: id, metadata: { quotationNumber: q.quotationNumber } });
  return q;
}

export async function rejectSupplierQuotation(id: string, reason: string, req?: any) {
  const q = await SupplierQuotation.findById(id);
  if (!q) throw new AppError(404, 'عرض الأسعار غير موجود');
  if (!['draft', 'submitted'].includes(q.status)) throw new AppError(409, `لا يمكن رفض عرض بحالة ${q.status}`, 'INVALID_STATUS_TRANSITION');
  q.status = 'rejected'; q.rejectionReason = reason;
  await q.save();
  await logProcurementAudit(req, { action: 'procurement.quotation_rejected', resource: 'SupplierQuotation', resourceId: id, metadata: { quotationNumber: q.quotationNumber, reason } });
  return q;
}

export async function compareSupplierQuotations(rfqId: string) {
  const rfq = await RFQ.findById(rfqId);
  if (!rfq) throw new AppError(404, 'طلب عرض الأسعار غير موجود');
  const quotations = await SupplierQuotation.find({ rfq: rfqId, status: { $in: ['submitted', 'selected'] } }).populate('supplier', 'name email phone').populate('items.inventoryItem', 'name code unit').sort({ totalAmount: 1 }).lean();
  const itemComparisons: any[] = [];
  for (const rfqItem of rfq.items) {
    const itemId = String(rfqItem.inventoryItem);
    const itemQuotes = quotations.map(q => {
      const qItem = q.items.find((qi: any) => String(qi.inventoryItem) === itemId);
      return { quotationId: q._id, supplier: q.supplier, unitPrice: qItem?.unitPrice || 0, lineTotal: qItem?.lineTotal || 0, leadTimeDays: qItem?.leadTimeDays || (q as any).leadTimeDays || null };
    }).filter(q => q.unitPrice > 0).sort((a: any, b: any) => a.unitPrice - b.unitPrice);
    itemComparisons.push({ inventoryItem: itemId, description: rfqItem.description, quantity: rfqItem.quantity, unit: rfqItem.unit, quotes: itemQuotes, lowestPrice: itemQuotes.length > 0 ? itemQuotes[0].unitPrice : null });
  }
  const overallComparison = quotations.map(q => ({ quotationId: q._id, supplier: q.supplier, totalAmount: q.totalAmount, leadTimeDays: (q as any).leadTimeDays, itemCoverage: q.items.length, paymentTerms: (q as any).paymentTerms }));
  return { rfq: { _id: rfq._id, rfqNumber: rfq.rfqNumber, title: rfq.title }, quotations, itemComparisons, overallComparison };
}

/* ─── Purchase Return lifecycle ───────────────────────────────────────────── */

export async function createPurchaseReturn(input: {
  purchaseOrderId: string; goodsReceiptId?: string; reason: string; branch?: string; department?: string;
  items: Array<{ inventoryItem: string; stockBatch?: string; quantity: number; unitPrice: number; taxRate?: number }>;
  notes?: string;
}, req?: any) {
  const po = await PurchaseOrder.findById(input.purchaseOrderId);
  if (!po) throw new AppError(404, 'أمر الشراء غير موجود');
  if (!input.items.length) throw new AppError(400, 'يجب إضافة صنف واحد على الأقل');

  const existingReturns = await PurchaseReturn.find({ purchaseOrder: po._id, status: { $in: ['approved', 'processed'] } });
  for (const item of input.items) {
    validateQuantity(item.quantity); validateUnitCost(item.unitPrice);
    const poLine = po.items.find(pl => String(pl.item) === item.inventoryItem);
    if (!poLine) throw new AppError(400, `البند ${item.inventoryItem} غير موجود في أمر الشراء`);
    const totalReturned = existingReturns.reduce((sum, ret) => sum + (ret.items.find(ri => String(ri.inventoryItem) === item.inventoryItem)?.quantity || 0), 0);
    const available = poLine.receivedQuantity - totalReturned;
    if (item.quantity > available) throw new AppError(400, `الكمية (${item.quantity}) تتجاوز المتاح للمرتجع (${available})`, 'PURCHASE_RETURN_EXCEEDS_RECEIVED');
  }

  const returnNumber = await nextReturnNumber();
  const items = input.items.map(item => {
    const base = round2(item.unitPrice * item.quantity); const taxRate = item.taxRate || 0;
    const taxAmount = round2(base * (taxRate / 100)); const total = round2(base + taxAmount);
    return { inventoryItem: new mongoose.Types.ObjectId(item.inventoryItem), stockBatch: item.stockBatch ? new mongoose.Types.ObjectId(item.stockBatch) : undefined, quantity: item.quantity, unitPrice: item.unitPrice, taxRate, taxAmount, total };
  });
  const subtotal = round2(items.reduce((s, i) => s + i.total - i.taxAmount, 0));
  const taxAmount = round2(items.reduce((s, i) => s + i.taxAmount, 0));
  const totalAmount = round2(subtotal + taxAmount);

  const ret = await PurchaseReturn.create({
    returnNumber, purchaseOrder: po._id, supplier: po.supplier,
    goodsReceipt: input.goodsReceiptId ? new mongoose.Types.ObjectId(input.goodsReceiptId) : undefined,
    branch: input.branch ? new mongoose.Types.ObjectId(input.branch) : po.branch,
    department: input.department ? new mongoose.Types.ObjectId(input.department) : po.department,
    reason: input.reason, items, subtotal, taxAmount, totalAmount, notes: input.notes,
    createdBy: new mongoose.Types.ObjectId(req?.user?.id),
  });
  await logProcurementAudit(req, { action: 'procurement.return_created', resource: 'PurchaseReturn', resourceId: String(ret._id), metadata: { returnNumber, totalAmount } });
  return ret;
}

export async function getPurchaseReturn(id: string) {
  const ret = await PurchaseReturn.findById(id).populate('purchaseOrder', 'poNumber').populate('supplier', 'name').populate('goodsReceipt', 'receiptNumber').populate('items.inventoryItem', 'name code').populate('createdBy', 'name email').lean();
  if (!ret) throw new AppError(404, 'المرتجع غير موجود');
  return ret;
}

export async function listPurchaseReturns(filters: { status?: string; supplierId?: string; poId?: string; page?: number; limit?: number }) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};
  if (filters.status) match.status = filters.status;
  if (filters.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);
  if (filters.poId) match.purchaseOrder = new mongoose.Types.ObjectId(filters.poId);
  const total = await PurchaseReturn.countDocuments(match);
  const data = await PurchaseReturn.find(match).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).populate('purchaseOrder', 'poNumber').populate('supplier', 'name').lean();
  return { data, pagination: paginationMeta(pagination, total) };
}

export async function submitPurchaseReturn(id: string, req?: any) {
  const ret = await PurchaseReturn.findById(id);
  if (!ret) throw new AppError(404, 'المرتجع غير موجود');
  if (ret.status !== 'draft') throw new AppError(409, `لا يمكن إرسال مرتجع بحالة ${ret.status}`, 'INVALID_STATUS_TRANSITION');
  ret.status = 'submitted'; await ret.save();
  await logProcurementAudit(req, { action: 'procurement.return_submitted', resource: 'PurchaseReturn', resourceId: id, metadata: { returnNumber: ret.returnNumber } });
  return ret;
}

export async function approvePurchaseReturn(id: string, approvedBy: string, req?: any) {
  const ret = await PurchaseReturn.findById(id);
  if (!ret) throw new AppError(404, 'المرتجع غير موجود');
  if (ret.status !== 'submitted') throw new AppError(409, `لا يمكن الموافقة على مرتجع بحالة ${ret.status}`, 'INVALID_STATUS_TRANSITION');
  ret.status = 'approved'; ret.approvedBy = new mongoose.Types.ObjectId(approvedBy); ret.approvedAt = new Date();
  await ret.save();
  await logProcurementAudit(req, { action: 'procurement.return_approved', resource: 'PurchaseReturn', resourceId: id, metadata: { returnNumber: ret.returnNumber } });
  return ret;
}

export async function processPurchaseReturn(id: string, processedBy: string, req?: any) {
  const ret = await PurchaseReturn.findById(id);
  if (!ret) throw new AppError(404, 'المرتجع غير موجود');
  if (ret.status !== 'approved') throw new AppError(409, `لا يمكن معالجة مرتجع بحالة ${ret.status}`, 'INVALID_STATUS_TRANSITION');
  const po = await PurchaseOrder.findById(ret.purchaseOrder);
  if (!po) throw new AppError(404, 'أمر الشراء المرتبط غير موجود');
  for (const item of ret.items) {
    await adjustStock({ direction: 'out', type: 'ADJUSTMENT_OUT', item: String(item.inventoryItem), warehouse: String(po.warehouse), quantity: item.quantity, unitCost: item.unitPrice, referenceType: 'PurchaseReturn', referenceId: String(ret._id), reason: `مرتجع شراء: ${ret.returnNumber}`, performedBy: processedBy });
  }
  ret.status = 'processed'; ret.processedBy = new mongoose.Types.ObjectId(processedBy); ret.processedAt = new Date();
  await ret.save();
  await logProcurementAudit(req, { action: 'procurement.return_processed', resource: 'PurchaseReturn', resourceId: id, metadata: { returnNumber: ret.returnNumber } });
  return ret;
}

export async function cancelPurchaseReturn(id: string, reason: string, req?: any) {
  const ret = await PurchaseReturn.findById(id);
  if (!ret) throw new AppError(404, 'المرتجع غير موجود');
  if (!['draft', 'submitted'].includes(ret.status)) throw new AppError(409, `لا يمكن إلغاء مرتجع بحالة ${ret.status}`, 'INVALID_STATUS_TRANSITION');
  ret.status = 'cancelled'; ret.cancellationReason = reason;
  await ret.save();
  await logProcurementAudit(req, { action: 'procurement.return_cancelled', resource: 'PurchaseReturn', resourceId: id, metadata: { returnNumber: ret.returnNumber, reason } });
  return ret;
}

/* ─── Supplier Invoice lifecycle ──────────────────────────────────────────── */

export async function createSupplierInvoice(input: {
  supplierId: string; purchaseOrderId?: string; goodsReceiptIds?: string[];
  invoiceDate?: string; dueDate?: string;
  subtotal?: number; taxAmount?: number; totalAmount: number;
  invoiceReference?: string; notes?: string;
}, req?: any) {
  const supplier = await Supplier.findById(input.supplierId);
  if (!supplier) throw new AppError(404, 'المورد غير موجود');
  const invoiceNumber = await nextSupplierInvoiceNumber();
  const invoice = await SupplierInvoice.create({
    invoiceNumber, supplier: new mongoose.Types.ObjectId(input.supplierId),
    purchaseOrder: input.purchaseOrderId ? new mongoose.Types.ObjectId(input.purchaseOrderId) : undefined,
    goodsReceipts: (input.goodsReceiptIds || []).map(id => new mongoose.Types.ObjectId(id)),
    invoiceDate: input.invoiceDate ? new Date(input.invoiceDate) : new Date(),
    dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
    subtotal: input.subtotal || 0, taxAmount: input.taxAmount || 0, totalAmount: input.totalAmount,
    invoiceReference: input.invoiceReference, notes: input.notes, outstandingAmount: input.totalAmount,
    createdBy: new mongoose.Types.ObjectId(req?.user?.id),
  });
  await logProcurementAudit(req, { action: 'procurement.supplier_invoice_created', resource: 'SupplierInvoice', resourceId: String(invoice._id), metadata: { invoiceNumber, totalAmount: input.totalAmount } });
  return invoice;
}

export async function getSupplierInvoice(id: string) {
  const inv = await SupplierInvoice.findById(id).populate('supplier', 'name email phone').populate('purchaseOrder', 'poNumber').populate('goodsReceipts', 'receiptNumber').populate('createdBy', 'name email').lean();
  if (!inv) throw new AppError(404, 'فاتورة المورد غير موجودة');
  return inv;
}

export async function listSupplierInvoices(filters: { supplierId?: string; status?: string; matchingStatus?: string; page?: number; limit?: number }) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};
  if (filters.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);
  if (filters.status) match.status = filters.status;
  if (filters.matchingStatus) match.matchingStatus = filters.matchingStatus;
  const total = await SupplierInvoice.countDocuments(match);
  const data = await SupplierInvoice.find(match).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).populate('supplier', 'name').populate('purchaseOrder', 'poNumber').lean();
  return { data, pagination: paginationMeta(pagination, total) };
}

export async function matchSupplierInvoice(id: string, req?: any) {
  const inv = await SupplierInvoice.findById(id);
  if (!inv) throw new AppError(404, 'فاتورة المورد غير موجودة');
  if (inv.status !== 'draft') throw new AppError(409, `لا يمكن مطابقة فاتورة بحالة ${inv.status}`, 'INVALID_STATUS_TRANSITION');
  if (!inv.purchaseOrder) throw new AppError(400, 'لا يمكن المطابقة بدون أمر شراء مرتبط', 'SUPPLIER_INVOICE_MATCH_FAILED');
  const po = await PurchaseOrder.findById(inv.purchaseOrder);
  if (!po) throw new AppError(404, 'أمر الشراء المرتبط غير موجود');

  const poTotal = po.totals.total; const invTotal = inv.totalAmount;
  const variance = Math.abs(poTotal - invTotal);
  const variancePercent = poTotal > 0 ? (variance / poTotal) * 100 : 0;
  let matchingStatus: 'matched' | 'partially_matched' | 'mismatch' = 'matched';
  if (variancePercent > 5) matchingStatus = 'mismatch';
  else if (variancePercent > 1) matchingStatus = 'partially_matched';

  for (const grId of inv.goodsReceipts) {
    const gr = await GoodsReceipt.findById(grId);
    if (gr) {
      for (const grLine of gr.lines) {
        const poLine = po.items.find(pl => String(pl.item) === String(grLine.item) && pl.invoicedQuantity < pl.receivedQuantity);
        if (poLine) { const rem = poLine.receivedQuantity - poLine.invoicedQuantity; const qty = Math.min(grLine.quantityReceived, rem); poLine.invoicedQuantity += qty; poLine.remainingInvoiceQuantity = poLine.receivedQuantity - poLine.invoicedQuantity; }
      }
    }
  }
  await po.save();
  inv.matchingStatus = matchingStatus; inv.status = matchingStatus === 'matched' ? 'matched' : matchingStatus as any;
  await inv.save();
  await logProcurementAudit(req, { action: 'procurement.supplier_invoice_matched', resource: 'SupplierInvoice', resourceId: id, metadata: { invoiceNumber: inv.invoiceNumber, matchingStatus, variance: round2(variance) } });
  return { invoice: inv, matchingStatus, variance: round2(variance), variancePercent: round2(variancePercent) };
}

export async function approveSupplierInvoice(id: string, approvedBy: string, req?: any) {
  const inv = await SupplierInvoice.findById(id);
  if (!inv) throw new AppError(404, 'فاتورة المورد غير موجودة');
  if (!['matched', 'partially_matched'].includes(inv.status)) throw new AppError(409, `لا يمكن الموافقة على فاتورة بحالة ${inv.status}`, 'INVALID_STATUS_TRANSITION');
  inv.status = 'approved'; inv.approvedBy = new mongoose.Types.ObjectId(approvedBy); inv.approvedAt = new Date();
  await inv.save();
  await logProcurementAudit(req, { action: 'procurement.supplier_invoice_approved', resource: 'SupplierInvoice', resourceId: id, metadata: { invoiceNumber: inv.invoiceNumber } });
  return inv;
}

export async function postSupplierInvoice(id: string, postedBy: string, req?: any) {
  const inv = await SupplierInvoice.findById(id);
  if (!inv) throw new AppError(404, 'فاتورة المورد غير موجودة');
  if (inv.status !== 'approved') throw new AppError(409, `لا يمكن نشر فاتورة بحالة ${inv.status}`, 'INVALID_STATUS_TRANSITION');

  try {
    const journal = await accountingService.createSystemJournal({
      sourceType: 'supplier_settlement' as any, sourceId: String(inv._id), eventType: 'supplier_invoice_posted',
      description: `فاتورة مورد ${inv.invoiceNumber} - ${inv.totalAmount}`,
      lines: [{ accountId: '', debit: inv.totalAmount, credit: 0, description: `فاتورة مورد ${inv.invoiceNumber}` }, { accountId: '', debit: 0, credit: inv.totalAmount, description: `حساب مورد` }],
      idempotencyKey: `SINV-${inv._id}-POST`,
    });
    await accountingService.postJournal(String(journal._id), postedBy);
  } catch { /* idempotent */ }

  if (inv.purchaseOrder) {
    const po = await PurchaseOrder.findById(inv.purchaseOrder);
    if (po) { po.invoicedAmount = round2(po.invoicedAmount + inv.totalAmount); po.outstandingAmount = round2(Math.max(0, po.totals.total - po.invoicedAmount)); await po.save(); }
  }
  inv.status = 'posted'; inv.postedAt = new Date(); inv.postedBy = new mongoose.Types.ObjectId(postedBy);
  await inv.save();
  await logProcurementAudit(req, { action: 'procurement.supplier_invoice_posted', resource: 'SupplierInvoice', resourceId: id, metadata: { invoiceNumber: inv.invoiceNumber } });
  return inv;
}

export async function cancelSupplierInvoice(id: string, reason: string, req?: any) {
  const inv = await SupplierInvoice.findById(id);
  if (!inv) throw new AppError(404, 'فاتورة المورد غير موجودة');
  if (inv.status === 'posted') throw new AppError(409, 'لا يمكن إلغاء فاتورة تم نشرها', 'SUPPLIER_INVOICE_ALREADY_POSTED');
  inv.status = 'cancelled'; inv.cancellationReason = reason;
  await inv.save();
  await logProcurementAudit(req, { action: 'procurement.supplier_invoice_cancelled', resource: 'SupplierInvoice', resourceId: id, metadata: { invoiceNumber: inv.invoiceNumber, reason } });
  return inv;
}

/* ─── Procurement Budget lifecycle ────────────────────────────────────────── */

export async function createProcurementBudget(input: { name: string; fiscalYear: number; allocatedAmount: number; branch?: string; department?: string; category?: string; startDate: string; endDate: string; notes?: string }, req?: any) {
  if (!input.name?.trim()) throw new AppError(400, 'اسم الميزانية مطلوب');
  const budgetNumber = await nextBudgetNumber();
  const budget = await ProcurementBudget.create({
    budgetNumber, name: input.name.trim(), fiscalYear: input.fiscalYear,
    branch: input.branch ? new mongoose.Types.ObjectId(input.branch) : undefined,
    department: input.department ? new mongoose.Types.ObjectId(input.department) : undefined,
    category: input.category, allocatedAmount: input.allocatedAmount,
    startDate: new Date(input.startDate), endDate: new Date(input.endDate), notes: input.notes,
    createdBy: new mongoose.Types.ObjectId(req?.user?.id),
  });
  await logProcurementAudit(req, { action: 'procurement.budget_created', resource: 'ProcurementBudget', resourceId: String(budget._id), metadata: { budgetNumber } });
  return budget;
}

export async function getProcurementBudget(id: string) {
  const b = await ProcurementBudget.findById(id).populate('branch', 'name').populate('department', 'name').populate('createdBy', 'name email').lean();
  if (!b) throw new AppError(404, 'الميزانية غير موجودة');
  return b;
}

export async function listProcurementBudgets(filters: { fiscalYear?: number; status?: string; branch?: string; page?: number; limit?: number }) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};
  if (filters.fiscalYear) match.fiscalYear = filters.fiscalYear;
  if (filters.status) match.status = filters.status;
  if (filters.branch) match.branch = new mongoose.Types.ObjectId(filters.branch);
  const total = await ProcurementBudget.countDocuments(match);
  const data = await ProcurementBudget.find(match).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean();
  return { data, pagination: paginationMeta(pagination, total) };
}

export async function updateProcurementBudget(id: string, update: { name?: string; allocatedAmount?: number; notes?: string }, req?: any) {
  const b = await ProcurementBudget.findById(id);
  if (!b) throw new AppError(404, 'الميزانية غير موجودة');
  if (b.status !== 'draft') throw new AppError(409, 'لا يمكن تعديل ميزانية نشطة', 'BUDGET_INACTIVE');
  if (update.name) b.name = update.name;
  if (update.allocatedAmount !== undefined) b.allocatedAmount = update.allocatedAmount;
  if (update.notes !== undefined) b.notes = update.notes;
  await b.save();
  await logProcurementAudit(req, { action: 'procurement.budget_updated', resource: 'ProcurementBudget', resourceId: id, metadata: { budgetNumber: b.budgetNumber } });
  return b;
}

export async function activateProcurementBudget(id: string, req?: any) {
  const b = await ProcurementBudget.findById(id);
  if (!b) throw new AppError(404, 'الميزانية غير موجودة');
  if (b.status !== 'draft') throw new AppError(409, `لا يمكن تفعيل ميزانية بحالة ${b.status}`, 'INVALID_STATUS_TRANSITION');
  b.status = 'active'; b.approvedBy = new mongoose.Types.ObjectId(req?.user?.id); b.approvedAt = new Date();
  await b.save();
  await logProcurementAudit(req, { action: 'procurement.budget_activated', resource: 'ProcurementBudget', resourceId: id, metadata: { budgetNumber: b.budgetNumber } });
  return b;
}

export async function closeProcurementBudget(id: string, req?: any) {
  const b = await ProcurementBudget.findById(id);
  if (!b) throw new AppError(404, 'الميزانية غير موجودة');
  if (b.status !== 'active') throw new AppError(409, `لا يمكن إغلاق ميزانية بحالة ${b.status}`, 'INVALID_STATUS_TRANSITION');
  b.status = 'closed';
  await b.save();
  await logProcurementAudit(req, { action: 'procurement.budget_closed', resource: 'ProcurementBudget', resourceId: id, metadata: { budgetNumber: b.budgetNumber } });
  return b;
}

/* ─── Supplier Evaluation ─────────────────────────────────────────────────── */

export async function createSupplierEvaluation(input: {
  supplierId: string; purchaseOrderId?: string; goodsReceiptId?: string;
  qualityScore: number; deliveryScore: number; priceScore: number; serviceScore: number; complianceScore: number;
  comments?: string;
}, req?: any) {
  const supplier = await Supplier.findById(input.supplierId);
  if (!supplier) throw new AppError(404, 'المورد غير موجود');
  for (const [name, val] of [['quality', input.qualityScore], ['delivery', input.deliveryScore], ['price', input.priceScore], ['service', input.serviceScore], ['compliance', input.complianceScore]]) {
    if (typeof val !== 'number' || val < 0 || val > 100) throw new AppError(400, `درجة ${name} يجب أن تكون بين 0 و 100`);
  }
  const evaluationNumber = await nextEvaluationNumber();
  const evaluation = await SupplierEvaluation.create({
    evaluationNumber, supplier: new mongoose.Types.ObjectId(input.supplierId),
    purchaseOrder: input.purchaseOrderId ? new mongoose.Types.ObjectId(input.purchaseOrderId) : undefined,
    goodsReceipt: input.goodsReceiptId ? new mongoose.Types.ObjectId(input.goodsReceiptId) : undefined,
    evaluatedBy: new mongoose.Types.ObjectId(req?.user?.id),
    qualityScore: input.qualityScore, deliveryScore: input.deliveryScore, priceScore: input.priceScore,
    serviceScore: input.serviceScore, complianceScore: input.complianceScore, comments: input.comments,
  });
  await logProcurementAudit(req, { action: 'procurement.evaluation_created', resource: 'SupplierEvaluation', resourceId: String(evaluation._id), metadata: { evaluationNumber, overallScore: evaluation.overallScore } });
  return evaluation;
}

export async function getSupplierEvaluation(id: string) {
  const ev = await SupplierEvaluation.findById(id).populate('supplier', 'name').populate('purchaseOrder', 'poNumber').populate('evaluatedBy', 'name email').lean();
  if (!ev) throw new AppError(404, 'تقييم المورد غير موجود');
  return ev;
}

export async function listSupplierEvaluations(filters: { supplierId?: string; page?: number; limit?: number }) {
  const pagination = parsePagination({ page: filters.page, limit: filters.limit });
  const match: Record<string, any> = {};
  if (filters.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);
  const total = await SupplierEvaluation.countDocuments(match);
  const data = await SupplierEvaluation.find(match).sort({ evaluationDate: -1 }).skip(pagination.skip).limit(pagination.limit).populate('supplier', 'name').lean();
  return { data, pagination: paginationMeta(pagination, total) };
}

/* ─── Enhanced Supplier Performance ───────────────────────────────────────── */

export async function getEnhancedSupplierPerformance(supplierId: string) {
  const supplier = await Supplier.findById(supplierId).lean();
  if (!supplier) throw new AppError(404, 'المورد غير موجود');

  const [poStats] = await PurchaseOrder.aggregate([
    { $match: { supplier: new mongoose.Types.ObjectId(supplierId) } },
    { $group: { _id: null, totalOrders: { $sum: 1 }, completedOrders: { $sum: { $cond: [{ $in: ['$status', ['closed', 'fully_received']] }, 1, 0] } }, cancelledOrders: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } }, totalOrderedAmount: { $sum: '$totals.total' } } },
  ]);

  const [grStats] = await GoodsReceipt.aggregate([
    { $match: { supplier: new mongoose.Types.ObjectId(supplierId), status: 'posted' } },
    { $group: { _id: null, totalReceived: { $sum: 1 }, totalReceivedAmount: { $sum: '$lines.unitCost' } } },
  ]);

  const evaluations = await SupplierEvaluation.find({ supplier: new mongoose.Types.ObjectId(supplierId) }).sort({ evaluationDate: -1 }).limit(10).lean();
  const avgScores = evaluations.length > 0 ? {
    quality: round2(evaluations.reduce((s, e) => s + e.qualityScore, 0) / evaluations.length),
    delivery: round2(evaluations.reduce((s, e) => s + e.deliveryScore, 0) / evaluations.length),
    price: round2(evaluations.reduce((s, e) => s + e.priceScore, 0) / evaluations.length),
    service: round2(evaluations.reduce((s, e) => s + e.serviceScore, 0) / evaluations.length),
    overall: round2(evaluations.reduce((s, e) => s + e.overallScore, 0) / evaluations.length),
  } : null;

  return {
    supplier, metrics: {
      totalOrders: poStats?.totalOrders ?? 0, completedOrders: poStats?.completedOrders ?? 0,
      cancelledOrders: poStats?.cancelledOrders ?? 0, totalOrderedAmount: round2(poStats?.totalOrderedAmount ?? 0),
      totalReceived: grStats?.totalReceived ?? 0,
      completionRate: poStats?.totalOrders ? round2((poStats.completedOrders / poStats.totalOrders) * 100) : 0,
      cancellationRate: poStats?.totalOrders ? round2((poStats.cancelledOrders / poStats.totalOrders) * 100) : 0,
      averageScores: avgScores, evaluationCount: evaluations.length,
    },
  };
}

/* ─── Procurement Analytics ───────────────────────────────────────────────── */

export async function getProcurementDashboard(filters?: { startDate?: string; endDate?: string; branchId?: string; supplierId?: string }) {
  const match: Record<string, any> = {};
  if (filters?.startDate || filters?.endDate) {
    match.createdAt = {};
    if (filters.startDate) match.createdAt.$gte = new Date(filters.startDate);
    if (filters.endDate) match.createdAt.$lte = new Date(filters.endDate);
  }

  const [prStats, poStats, grStats, returnStats, invoiceStats, budgetStats] = await Promise.all([
    PurchaseRequest.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    PurchaseOrder.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$totals.total' } } }]),
    GoodsReceipt.aggregate([{ $match: { ...match, status: 'posted' } }, { $group: { _id: null, count: { $sum: 1 } } }]),
    PurchaseReturn.aggregate([{ $match: match }, { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$totalAmount' } } }]),
    SupplierInvoice.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$totalAmount' } } }]),
    ProcurementBudget.aggregate([{ $match: { status: 'active' } }, { $group: { _id: null, totalAllocated: { $sum: '$allocatedAmount' }, totalCommitted: { $sum: '$committedAmount' }, totalSpent: { $sum: '$spentAmount' } } }]),
  ]);

  return {
    purchaseRequests: { total: prStats.reduce((s, r) => s + r.count, 0), byStatus: prStats },
    purchaseOrders: { total: poStats.reduce((s, r) => s + r.count, 0), totalValue: round2(poStats.reduce((s, r) => s + r.total, 0)), byStatus: poStats },
    goodsReceipts: { total: grStats[0]?.count ?? 0 },
    purchaseReturns: { total: returnStats[0]?.count ?? 0, totalValue: round2(returnStats[0]?.total ?? 0) },
    supplierInvoices: { total: invoiceStats.reduce((s, r) => s + r.count, 0), byStatus: invoiceStats },
    budgets: budgetStats[0] ? { allocated: round2(budgetStats[0].totalAllocated), committed: round2(budgetStats[0].totalCommitted), spent: round2(budgetStats[0].totalSpent) } : null,
  };
}

export async function getProcurementSpendAnalytics(filters?: { startDate?: string; endDate?: string; branchId?: string; supplierId?: string }) {
  const match: Record<string, any> = { status: { $in: ['closed', 'fully_received', 'partially_received', 'partially_invoiced', 'fully_invoiced'] } };
  if (filters?.startDate || filters?.endDate) {
    match.createdAt = {};
    if (filters.startDate) match.createdAt.$gte = new Date(filters.startDate);
    if (filters.endDate) match.createdAt.$lte = new Date(filters.endDate);
  }
  if (filters?.branchId) match.branch = new mongoose.Types.ObjectId(filters.branchId);
  if (filters?.supplierId) match.supplier = new mongoose.Types.ObjectId(filters.supplierId);

  const [bySupplier, byMonth, totalSpend] = await Promise.all([
    PurchaseOrder.aggregate([
      { $match: match },
      { $group: { _id: '$supplier', totalAmount: { $sum: '$totals.total' }, orderCount: { $sum: 1 } } },
      { $lookup: { from: 'suppliers', localField: '_id', foreignField: '_id', as: 'supplierInfo' } },
      { $unwind: { path: '$supplierInfo', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 1, name: '$supplierInfo.name', totalAmount: 1, orderCount: 1 } },
      { $sort: { totalAmount: -1 } },
      { $limit: 10 },
    ]),
    PurchaseOrder.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, total: { $sum: '$totals.total' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    PurchaseOrder.aggregate([
      { $match: match },
      { $group: { _id: null, total: { $sum: '$totals.total' }, count: { $sum: 1 } } },
    ]),
  ]);

  return { totalSpend: round2(totalSpend[0]?.total ?? 0), orderCount: totalSpend[0]?.count ?? 0, bySupplier, byMonth };
}

export async function getProcurementVarianceAnalytics(filters?: { startDate?: string; endDate?: string }) {
  const match: Record<string, any> = { matchingStatus: { $in: ['matched', 'partially_matched', 'mismatch'] } };
  if (filters?.startDate || filters?.endDate) {
    match.createdAt = {};
    if (filters.startDate) match.createdAt.$gte = new Date(filters.startDate);
    if (filters.endDate) match.createdAt.$lte = new Date(filters.endDate);
  }
  const [byStatus, invoiceCount] = await Promise.all([
    SupplierInvoice.aggregate([{ $match: match }, { $group: { _id: '$matchingStatus', count: { $sum: 1 }, totalAmount: { $sum: '$totalAmount' } } }]),
    SupplierInvoice.countDocuments(match),
  ]);
  return { totalInvoices: invoiceCount, byStatus };
}
