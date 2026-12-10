import mongoose from 'mongoose';
import StockBatch, { IStockBatchDocument } from '../models/StockBatch';
import StockMovement from '../models/StockMovement';
import InventoryItem from '../models/InventoryItem';
import Warehouse from '../models/Warehouse';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { nextMovementNumber } from './counterService';
import { parsePagination, paginationMeta } from '../utils/pagination';

/* ─── Types ─────────────────────────────────────────────────────────────── */

export type MovementType =
  | 'RECEIPT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'DISPENSE'
  | 'CONSUMPTION'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'RETURN'
  | 'DAMAGE'
  | 'EXPIRY';

export interface ApplyMovementInput {
  type: MovementType;
  item: string;
  warehouse: string;
  batchNumber?: string;
  expiryDate?: string;
  quantity: number;
  unitCost?: number;
  referenceType?: string;
  referenceId?: string;
  reason?: string;
  performedBy?: string;
  req?: any;
}

export interface AdjustMovementInput extends ApplyMovementInput {
  direction: 'in' | 'out';
}

export interface TransferLine {
  item: string;
  quantity: number;
  batchNumber?: string;
  expiryDate?: string;
  unitCost?: number;
}

export interface FefoAllocation {
  batchId: string;
  batchNumber: string;
  quantity: number;
  unitCost: number;
  expiryDate?: Date;
}

/* ─── Helpers ───────────────────────────────────────────────────────────── */

function validateQuantity(qty: number): void {
  if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0 || qty > 1e9) {
    throw new AppError(400, 'الكمية يجب أن تكون عددًا صحيحًا موجبًا لا يتجاوز مليار', 'INVALID_QUANTITY');
  }
}

function validateUnitCost(cost: number | undefined, required: boolean): void {
  if (required && (cost === undefined || cost === null)) {
    throw new AppError(400, 'تكلفة الوحدة مطلوبة لهذا النوع من الحركات', 'UNIT_COST_REQUIRED');
  }
  if (cost !== undefined && cost !== null) {
    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) {
      throw new AppError(400, 'تكلفة الوحدة يجب أن تكون عددًا موجبًا أو صفرًا', 'INVALID_UNIT_COST');
    }
  }
}

async function validateItemType(itemId: string): Promise<any> {
  const item = await InventoryItem.findById(itemId);
  if (!item) throw new AppError(404, 'الصنف غير موجود', 'ITEM_NOT_FOUND');
  if (!item.isActive) throw new AppError(400, 'الصنف غير نشط', 'ITEM_INACTIVE');
  return item;
}

async function validateWarehouse(warehouseId: string): Promise<any> {
  const wh = await Warehouse.findById(warehouseId);
  if (!wh) throw new AppError(404, 'المستودع غير موجود', 'WAREHOUSE_NOT_FOUND');
  if (!wh.isActive) throw new AppError(400, 'المستودع غير نشط', 'WAREHOUSE_INACTIVE');
  return wh;
}

async function logInventoryAudit(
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

async function depleteBatchIfNeeded(batchId: string, session?: mongoose.ClientSession): Promise<void> {
  const opts = session ? { session } : {};
  await StockBatch.findOneAndUpdate(
    { _id: batchId, availableQuantity: { $lte: 0 }, status: 'active' },
    { $set: { status: 'depleted' } },
    opts
  );
}

/* ─── FEFO Resolution ──────────────────────────────────────────────────── */

async function resolveFefoAllocations(
  itemId: string,
  warehouseId: string,
  totalQty: number
): Promise<FefoAllocation[]> {
  const batches = await StockBatch.find({
    item: itemId,
    warehouse: warehouseId,
    status: 'active',
    availableQuantity: { $gt: 0 },
  }).sort({ expiryDate: 1 });

  const totalAvailable = batches.reduce((sum, b) => sum + b.availableQuantity, 0);
  if (totalAvailable < totalQty) {
    throw new AppError(400, `المخزون غير كافٍ — المتوفر: ${totalAvailable}، المطلوب: ${totalQty}`, 'INSUFFICIENT_STOCK');
  }

  const allocations: FefoAllocation[] = [];
  let remaining = totalQty;

  for (const batch of batches) {
    if (remaining <= 0) break;
    const draw = Math.min(batch.availableQuantity, remaining);
    allocations.push({
      batchId: String(batch._id),
      batchNumber: batch.batchNumber,
      quantity: draw,
      unitCost: batch.unitCost,
      expiryDate: batch.expiryDate,
    });
    remaining -= draw;
  }

  return allocations;
}

/* ─── Movement Number Generation ───────────────────────────────────────── */

async function generateMovementNumbers(count: number): Promise<string[]> {
  const numbers: string[] = [];
  for (let i = 0; i < count; i++) {
    numbers.push(await nextMovementNumber());
  }
  return numbers;
}

/* ─── Public Operations ─────────────────────────────────────────────────── */

/**
 * Receive stock into a warehouse — batch-aware inbound.
 */
export async function receiveStock(
  input: ApplyMovementInput,
  req?: any
): Promise<{ movements: any[]; batch: IStockBatchDocument }> {
  await validateItemType(input.item);
  await validateWarehouse(input.warehouse);
  validateQuantity(input.quantity);
  validateUnitCost(input.unitCost, true);

  const batchNumber = input.batchNumber || 'STD';
  const actorId = input.performedBy || req?.user?.id;

  const batch = await StockBatch.findOneAndUpdate(
    { warehouse: input.warehouse, item: input.item, batchNumber },
    {
      $inc: { receivedQuantity: input.quantity, availableQuantity: input.quantity },
      $setOnInsert: {
        warehouse: input.warehouse,
        item: input.item,
        batchNumber,
        unitCost: input.unitCost!,
        expiryDate: input.expiryDate ? new Date(input.expiryDate) : undefined,
        status: 'active',
        receivedAt: new Date(),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const movementNumber = await nextMovementNumber();
  const movement = await StockMovement.create({
    movementNumber,
    item: input.item,
    warehouse: input.warehouse,
    batch: batch._id,
    type: input.type,
    quantity: input.quantity,
    unitCost: input.unitCost,
    referenceType: input.referenceType,
    referenceId: input.referenceId ? new mongoose.Types.ObjectId(input.referenceId) : undefined,
    reason: input.reason,
    performedBy: actorId ? new mongoose.Types.ObjectId(actorId) : undefined,
    createdAt: new Date(),
  });

  await logInventoryAudit(req, {
    action: 'inventory.stock_received',
    resource: 'StockBatch',
    resourceId: String(batch._id),
    metadata: {
      item: input.item,
      warehouse: input.warehouse,
      batchNumber,
      quantity: input.quantity,
      unitCost: input.unitCost,
    },
  });

  return { movements: [movement], batch };
}

/**
 * Deduct stock from a warehouse — FEFO for batch-controlled items.
 * Atomic guard prevents negative stock.
 */
/* Transaction support check — same pattern as paymentService.
   Standalone mongod does not support multi-doc transactions;
   replica sets do. Either way the atomic guard is the real safety net. */
async function supportsTransactions(): Promise<boolean> {
  try {
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    return typeof (hello as { msg?: string }).msg === 'string' &&
      (hello as { msg?: string }).msg!.includes('replica set');
  } catch { return false; }
}

export async function deductStock(
  input: ApplyMovementInput,
  req?: any
): Promise<{ movements: any[]; batchAllocations: FefoAllocation[] }> {
  await validateItemType(input.item);
  await validateWarehouse(input.warehouse);
  validateQuantity(input.quantity);

  const allocations = await resolveFefoAllocations(input.item, input.warehouse, input.quantity);
  const actorId = input.performedBy || req?.user?.id;

  if (await supportsTransactions()) {
    const session = await mongoose.startSession();
    try {
      let result: { movements: any[]; batchAllocations: FefoAllocation[] };
      await session.withTransaction(async () => {
        result = await executeDeductions(input, allocations, actorId, session);
      });
      return result!;
    } finally {
      await session.endSession();
    }
  }

  /* Standalone fallback — sequential atomic operations, no transaction.
     Each findOneAndUpdate carries its own negative-stock guard. */
  return executeDeductions(input, allocations, actorId);
}

async function executeDeductions(
  input: ApplyMovementInput,
  allocations: FefoAllocation[],
  actorId: string | undefined,
  session?: mongoose.ClientSession
): Promise<{ movements: any[]; batchAllocations: FefoAllocation[] }> {
  const movementNumbers = await generateMovementNumbers(allocations.length);
  const movements: any[] = [];
  const opts = session ? { session } : {};

  try {
    for (let i = 0; i < allocations.length; i++) {
      const alloc = allocations[i];
      const updated = await StockBatch.findOneAndUpdate(
        {
          _id: alloc.batchId,
          availableQuantity: { $gte: alloc.quantity },
          status: 'active',
        },
        { $inc: { availableQuantity: -alloc.quantity } },
        { new: true, ...opts }
      );

      if (!updated) {
        if (session) await session.abortTransaction();
        throw new AppError(400, 'المخزون غير كافٍ — تم تعديل الدفعات أثناء المعالجة', 'INSUFFICIENT_STOCK');
      }

      const [movement] = await StockMovement.create(
        [{
          movementNumber: movementNumbers[i],
          item: input.item,
          warehouse: input.warehouse,
          batch: alloc.batchId,
          type: input.type,
          quantity: alloc.quantity,
          unitCost: alloc.unitCost,
          referenceType: input.referenceType,
          referenceId: input.referenceId ? new mongoose.Types.ObjectId(input.referenceId) : undefined,
          reason: input.reason,
          performedBy: actorId ? new mongoose.Types.ObjectId(actorId) : undefined,
          createdAt: new Date(),
        }],
        opts
      );

      movements.push(movement);
      await depleteBatchIfNeeded(alloc.batchId);
    }
  } catch (err) {
    if (session) await session.abortTransaction();
    throw err;
  }

  await logInventoryAudit(undefined, {
    action: 'inventory.stock_deducted',
    resource: 'StockBatch',
    metadata: {
      item: input.item,
      warehouse: input.warehouse,
      type: input.type,
      totalQuantity: input.quantity,
      allocations: allocations.map((a) => ({ batchNumber: a.batchNumber, quantity: a.quantity })),
    },
  });

  return { movements, batchAllocations: allocations };
}

/**
 * Adjust stock — direction-aware wrapper.
 * direction='in': batches upserted, no guard.
 * direction='out': FEFO deduction with atomic guard.
 */
export async function adjustStock(
  input: AdjustMovementInput,
  req?: any
): Promise<{ movements: any[]; batch?: IStockBatchDocument; batchAllocations?: FefoAllocation[] }> {
  if (input.direction === 'in') {
    const result = await receiveStock(
      { ...input, type: 'ADJUSTMENT_IN' },
      req
    );
    return { movements: result.movements, batch: result.batch };
  }

  const result = await deductStock(
    { ...input, type: 'ADJUSTMENT_OUT' },
    req
  );
  return { movements: result.movements, batchAllocations: result.batchAllocations };
}

/**
 * Transfer stock between warehouses — thin wrapper called from procurementService or directly.
 * Outbound from source warehouse (TRANSFER_OUT).
 * Inbound to destination warehouse (TRANSFER_IN).
 */
export async function transferStock(
  transferId: string,
  line: TransferLine,
  actorId: string,
  req?: any
): Promise<{ outboundMovements: any[]; inboundMovements: any[] }> {
  const transfer = await (await import('../models/StockTransfer')).default.findById(transferId);
  if (!transfer) throw new AppError(404, 'الطلب غير موجود', 'TRANSFER_NOT_FOUND');

  const sourceWarehouse = String(transfer.fromWarehouse);
  const destWarehouse = String(transfer.toWarehouse);

  await validateItemType(line.item);
  await validateWarehouse(sourceWarehouse);
  await validateWarehouse(destWarehouse);

  const outbound = await deductStock(
    {
      type: 'TRANSFER_OUT',
      item: line.item,
      warehouse: sourceWarehouse,
      batchNumber: line.batchNumber,
      expiryDate: line.expiryDate,
      quantity: line.quantity,
      unitCost: line.unitCost,
      referenceType: 'Transfer',
      referenceId: transferId,
      performedBy: actorId,
    },
    req
  );

  const inbound = await receiveStock(
    {
      type: 'TRANSFER_IN',
      item: line.item,
      warehouse: destWarehouse,
      batchNumber: line.batchNumber || `TRF-${transferId.slice(-6).toUpperCase()}`,
      expiryDate: line.expiryDate,
      quantity: line.quantity,
      unitCost: line.unitCost ?? outbound.batchAllocations[0]?.unitCost,
      referenceType: 'Transfer',
      referenceId: transferId,
      reason: `تحويل من ${sourceWarehouse}`,
      performedBy: actorId,
    },
    req
  );

  return {
    outboundMovements: outbound.movements,
    inboundMovements: inbound.movements,
  };
}

/**
 * Get stock balance — aggregated across batches, paginated.
 */
export async function getStockBalance(
  itemId?: string,
  warehouseId?: string,
  query: Record<string, unknown> = {}
): Promise<{
  data: Array<{
    item: { _id: string; name: string; code: string; unit: string };
    warehouse: { _id: string; name: string; code: string };
    batches: Array<{
      _id: string;
      batchNumber: string;
      availableQuantity: number;
      receivedQuantity: number;
      unitCost: number;
      expiryDate?: Date;
      status: string;
    }>;
    totalAvailable: number;
    totalReceived: number;
  }>;
  pagination: ReturnType<typeof paginationMeta>;
}> {
  const pagination = parsePagination(query);
  const match: Record<string, any> = {};
  if (itemId) match.item = new mongoose.Types.ObjectId(itemId);
  if (warehouseId) match.warehouse = new mongoose.Types.ObjectId(warehouseId);

  const pipeline: any[] = [
    { $match: match },
    {
      $group: {
        _id: { item: '$item', warehouse: '$warehouse' },
        totalAvailable: { $sum: '$availableQuantity' },
        totalReceived: { $sum: '$receivedQuantity' },
        batches: {
          $push: {
            _id: '$_id',
            batchNumber: '$batchNumber',
            availableQuantity: '$availableQuantity',
            receivedQuantity: '$receivedQuantity',
            unitCost: '$unitCost',
            expiryDate: '$expiryDate',
            status: '$status',
          },
        },
      },
    },
    {
      $facet: {
        data: [
          { $sort: { '_id.item': 1, '_id.warehouse': 1 } },
          { $skip: pagination.skip },
          { $limit: pagination.limit },
          {
            $lookup: {
              from: 'inventoryitems',
              localField: '_id.item',
              foreignField: '_id',
              as: 'itemDoc',
            },
          },
          { $unwind: '$itemDoc' },
          {
            $lookup: {
              from: 'warehouses',
              localField: '_id.warehouse',
              foreignField: '_id',
              as: 'warehouseDoc',
            },
          },
          { $unwind: '$warehouseDoc' },
          {
            $project: {
              _id: 0,
              item: {
                _id: '$itemDoc._id',
                name: '$itemDoc.name',
                code: '$itemDoc.code',
                unit: '$itemDoc.unit',
                reorderLevel: '$itemDoc.reorderLevel',
                reorderQuantity: '$itemDoc.reorderQuantity',
              },
              warehouse: {
                _id: '$warehouseDoc._id',
                name: '$warehouseDoc.name',
                code: '$warehouseDoc.code',
                type: '$warehouseDoc.type',
                isActive: '$warehouseDoc.isActive',
              },
              batches: 1,
              totalAvailable: 1,
              totalReceived: 1,
            },
          },
        ],
        totalCount: [{ $count: 'total' }],
      },
    },
  ];

  const [result] = await StockBatch.aggregate(pipeline);
  const total = result?.totalCount?.[0]?.total ?? 0;

  return {
    data: result?.data ?? [],
    pagination: paginationMeta(pagination, total),
  };
}

/**
 * Get stock ledger — append-only movement history with filters.
 */
export async function getStockLedger(params: {
  item?: string;
  warehouse?: string;
  type?: MovementType;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}): Promise<{
  data: any[];
  pagination: ReturnType<typeof paginationMeta>;
}> {
  const pagination = parsePagination({ page: params.page, limit: params.limit });
  const filter: Record<string, any> = {};

  if (params.item) filter.item = new mongoose.Types.ObjectId(params.item);
  if (params.warehouse) filter.warehouse = new mongoose.Types.ObjectId(params.warehouse);
  if (params.type) filter.type = params.type;
  if (params.from || params.to) {
    filter.createdAt = {};
    if (params.from) filter.createdAt.$gte = new Date(params.from);
    if (params.to) filter.createdAt.$lte = new Date(params.to);
  }

  const total = await StockMovement.countDocuments(filter);
  const data = await StockMovement.find(filter)
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .populate('item', 'name code unit')
    .populate('warehouse', 'name code')
    .populate('batch', 'batchNumber')
    .lean();

  return { data, pagination: paginationMeta(pagination, total) };
}

/**
 * Get low stock items — where available ≤ reorderLevel.
 */
export async function getLowStockItems(
  query: Record<string, unknown> = {}
): Promise<{
  data: Array<{
    item: { _id: string; name: string; code: string; reorderLevel: number; reorderQuantity: number };
    warehouse: { _id: string; name: string; code: string };
    available: number;
    reorderLevel: number;
    reorderQuantity: number;
  }>;
  pagination: ReturnType<typeof paginationMeta>;
}> {
  const pagination = parsePagination(query);

  const pipeline: any[] = [
    { $match: { status: 'active' } },
    {
      $group: {
        _id: { item: '$item', warehouse: '$warehouse' },
        totalAvailable: { $sum: '$availableQuantity' },
      },
    },
    {
      $lookup: {
        from: 'inventoryitems',
        localField: '_id.item',
        foreignField: '_id',
        as: 'itemDoc',
      },
    },
    { $unwind: '$itemDoc' },
    {
      $match: {
        $expr: { $lte: ['$totalAvailable', '$itemDoc.reorderLevel'] },
        'itemDoc.reorderLevel': { $gt: 0 },
      },
    },
    {
      $lookup: {
        from: 'warehouses',
        localField: '_id.warehouse',
        foreignField: '_id',
        as: 'warehouseDoc',
      },
    },
    { $unwind: '$warehouseDoc' },
    {
      $facet: {
        data: [
          { $sort: { totalAvailable: 1 } },
          { $skip: pagination.skip },
          { $limit: pagination.limit },
          {
            $project: {
              _id: 0,
              item: {
                _id: '$itemDoc._id',
                name: '$itemDoc.name',
                code: '$itemDoc.code',
                reorderLevel: '$itemDoc.reorderLevel',
                reorderQuantity: '$itemDoc.reorderQuantity',
              },
              warehouse: {
                _id: '$warehouseDoc._id',
                name: '$warehouseDoc.name',
                code: '$warehouseDoc.code',
              },
              available: '$totalAvailable',
              reorderLevel: '$itemDoc.reorderLevel',
              reorderQuantity: '$itemDoc.reorderQuantity',
            },
          },
        ],
        totalCount: [{ $count: 'total' }],
      },
    },
  ];

  const [result] = await StockBatch.aggregate(pipeline);
  const total = result?.totalCount?.[0]?.total ?? 0;

  return {
    data: result?.data ?? [],
    pagination: paginationMeta(pagination, total),
  };
}

/**
 * Get expiring batches — batches expiring within N days.
 */
export async function getExpiringBatches(days: number = 30): Promise<IStockBatchDocument[]> {
  const now = new Date();
  const deadline = new Date(now);
  deadline.setDate(deadline.getDate() + days);

  return StockBatch.find({
    status: 'active',
    availableQuantity: { $gt: 0 },
    expiryDate: { $lte: deadline, $gte: now },
  })
    .sort({ expiryDate: 1 })
    .populate('item', 'name code unit')
    .populate('warehouse', 'name code')
    .lean() as unknown as IStockBatchDocument[];
}

/**
 * Get expired batches — expiryDate in the past, still has stock.
 */
export async function getExpiredBatches(): Promise<IStockBatchDocument[]> {
  return StockBatch.find({
    status: 'active',
    availableQuantity: { $gt: 0 },
    expiryDate: { $lt: new Date() },
  })
    .sort({ expiryDate: 1 })
    .populate('item', 'name code unit')
    .populate('warehouse', 'name code')
    .lean() as unknown as IStockBatchDocument[];
}
