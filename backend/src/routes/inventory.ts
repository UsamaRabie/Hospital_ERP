import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { PERMISSIONS } from '../constants/permissions';
import { protect, requireAnyPermission, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as inventoryService from '../services/inventoryService';
import StockTransfer from '../models/StockTransfer';
import { nextTransferNumber } from '../services/counterService';

const router = Router();
router.use(protect);

const queryObjectId = (field: string) =>
  query(field).optional({ values: 'falsy' }).isMongoId().withMessage(`معرف ${field} غير صالح`);
const paramObjectId = (field: string) =>
  param(field).isMongoId().withMessage(`معرف ${field} غير صالح`);

/* ==================== STOCK MOVEMENTS ==================== */
router.get(
  '/movements',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  validate([
    queryObjectId('item'),
    queryObjectId('warehouse'),
    query('type').optional({ values: 'falsy' }).isString().trim(),
    query('from').optional({ values: 'falsy' }).isISO8601().withMessage('تاريخ البداية غير صالح'),
    query('to').optional({ values: 'falsy' }).isISO8601().withMessage('تاريخ النهاية غير صالح'),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: any, res: any) => {
    const { item, warehouse, type, from, to } = req.query;
    const result = await inventoryService.getStockLedger({
      item: item as string | undefined,
      warehouse: warehouse as string | undefined,
      type,
      from: from as string | undefined,
      to: to as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

/* ==================== STOCK BALANCE ==================== */
/* PROCUREMENT_VIEW is accepted here on purpose: the accountant has no inventory
   rights, but the procurement dashboard needs to read stock levels. This is a
   read of balances only - no inventory mutation accepts PROCUREMENT_VIEW - so
   it does not make the accountant an inventory user. Revisit if stock balances
   should be restricted to inventory staff. */
router.get(
  '/stock',
  requireAnyPermission(PERMISSIONS.INVENTORY_VIEW, PERMISSIONS.PROCUREMENT_VIEW),
  validate([
    queryObjectId('item'),
    queryObjectId('warehouse'),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: any, res: any) => {
    const { item, warehouse } = req.query;
    const result = await inventoryService.getStockBalance(
      item as string | undefined,
      warehouse as string | undefined,
      { page: req.query.page, limit: req.query.limit }
    );
    res.json({ data: result.data, pagination: result.pagination });
  }
);

/* ==================== LOW STOCK ==================== */
router.get(
  '/low-stock',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  async (_req: any, res: any) => {
    const result = await inventoryService.getLowStockItems();
    res.json({ data: result.data, pagination: result.pagination });
  }
);

/* ==================== EXPIRING BATCHES ==================== */
router.get(
  '/expiring',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  validate([
    query('days').optional().isInt({ min: 1, max: 365 }).toInt(),
  ]),
  async (req: any, res: any) => {
    const days = Number(req.query.days) || 30;
    const data = await inventoryService.getExpiringBatches(days);
    res.json({ data });
  }
);

/* ==================== EXPIRED BATCHES ==================== */
router.get(
  '/expired',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  async (_req: any, res: any) => {
    const data = await inventoryService.getExpiredBatches();
    res.json({ data });
  }
);

/* ==================== RECEIVE STOCK ==================== */
router.post(
  '/receive',
  requirePermission(PERMISSIONS.INVENTORY_RECEIVE),
  validate([
    body('item').isString().trim().notEmpty().withMessage('معرف العنصر مطلوب'),
    body('warehouse').isString().trim().notEmpty().withMessage('معرف المستودع مطلوب'),
    body('batchNumber').optional({ values: 'falsy' }).isString().trim(),
    body('expiryDate').optional({ values: 'falsy' }).isISO8601().withMessage('تاريخ الانتهاء غير صالح'),
    body('quantity').isInt({ min: 1 }).withMessage('الكمية يجب أن تكون عددًا صحيحًا موجبًا').toInt(),
    body('unitCost').isFloat({ min: 0 }).withMessage('تكلفة الوحدة يجب أن تكون موجبًا أو صفرًا').toFloat(),
    body('reason').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: any, res: any) => {
    const { item, warehouse, batchNumber, expiryDate, quantity, unitCost, reason } = req.body;
    const result = await inventoryService.receiveStock(
      { type: 'RECEIPT', item, warehouse, batchNumber, expiryDate, quantity, unitCost, reason },
      req
    );
    res.status(201).json({ data: { movements: result.movements, batch: result.batch } });
  }
);

/* ==================== ADJUST STOCK ==================== */
router.post(
  '/adjust',
  requirePermission(PERMISSIONS.INVENTORY_ADJUST),
  validate([
    body('item').isString().trim().notEmpty().withMessage('معرف العنصر مطلوب'),
    body('warehouse').isString().trim().notEmpty().withMessage('معرف المستودع مطلوب'),
    body('direction').isIn(['in', 'out']).withMessage('الاتجاه يجب أن يكون in أو out'),
    body('quantity').isInt({ min: 1 }).withMessage('الكمية يجب أن تكون عددًا صحيحًا موجبًا').toInt(),
    body('unitCost').isFloat({ min: 0 }).withMessage('تكلفة الوحدة يجب أن تكون موجبًا أو صفرًا').toFloat(),
    body('reason').isString().trim().notEmpty().withMessage('سبب التعديل مطلوب'),
    body('batchNumber').optional({ values: 'falsy' }).isString().trim(),
    body('expiryDate').optional({ values: 'falsy' }).isISO8601().withMessage('تاريخ الانتهاء غير صالح'),
  ]),
  async (req: any, res: any) => {
    const { item, warehouse, direction, quantity, unitCost, reason, batchNumber, expiryDate } = req.body;
    const result = await inventoryService.adjustStock(
      {
        type: direction === 'in' ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
        item,
        warehouse,
        direction,
        quantity,
        unitCost,
        reason,
        batchNumber,
        expiryDate,
      },
      req
    );
    res.json({ data: { movements: result.movements, batch: result.batch, batchAllocations: result.batchAllocations } });
  }
);

/* ==================== DEDUCT STOCK ==================== */
router.post(
  '/deduct',
  requirePermission(PERMISSIONS.INVENTORY_ADJUST),
  validate([
    body('item').isString().trim().notEmpty().withMessage('معرف العنصر مطلوب'),
    body('warehouse').isString().trim().notEmpty().withMessage('معرف المستودع مطلوب'),
    body('quantity').isInt({ min: 1 }).withMessage('الكمية يجب أن تكون عددًا صحيحًا موجبًا').toInt(),
    body('reason').isString().trim().notEmpty().withMessage('سبب الخصم مطلوب'),
    body('batchNumber').optional({ values: 'falsy' }).isString().trim(),
    body('expiryDate').optional({ values: 'falsy' }).isISO8601(),
    body('unitCost').optional({ values: 'falsy' }).isFloat({ min: 0 }).toFloat(),
    body('referenceType').optional({ values: 'falsy' }).isString().trim(),
    body('referenceId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  async (req: any, res: any) => {
    const { item, warehouse, quantity, reason, batchNumber, expiryDate, unitCost, referenceType, referenceId } = req.body;
    const result = await inventoryService.deductStock(
      {
        type: 'CONSUMPTION',
        item,
        warehouse,
        quantity,
        reason,
        batchNumber,
        expiryDate,
        unitCost,
        referenceType,
        referenceId,
      },
      req
    );
    res.json({ data: { movements: result.movements, batchAllocations: result.batchAllocations } });
  }
);

/* ==================== TRANSFER STOCK ==================== */
router.post(
  '/transfer',
  requirePermission(PERMISSIONS.INVENTORY_TRANSFER),
  validate([
    body('fromWarehouse').isString().trim().notEmpty().withMessage('مستودع المصدر مطلوب'),
    body('toWarehouse').isString().trim().notEmpty().withMessage('مستودع الوجهة مطلوب'),
    body('item').isString().trim().notEmpty().withMessage('معرف العنصر مطلوب'),
    body('quantity').isInt({ min: 1 }).withMessage('الكمية يجب أن تكون عددًا صحيحًا موجبًا').toInt(),
    body('batchNumber').optional({ values: 'falsy' }).isString().trim(),
    body('expiryDate').optional({ values: 'falsy' }).isISO8601(),
    body('unitCost').optional({ values: 'falsy' }).isFloat({ min: 0 }).toFloat(),
    body('reason').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: any, res: any) => {
    const { fromWarehouse, toWarehouse, item, quantity, batchNumber, expiryDate, unitCost, reason } = req.body;

    if (fromWarehouse === toWarehouse) {
      return res.status(400).json({ message: 'مستودع المصدر والوجهة يجب أن يختلفا' });
    }

    const transferNumber = await nextTransferNumber();
    const transfer = await StockTransfer.create({
      transferNumber,
      fromWarehouse,
      toWarehouse,
      lines: [{ item, quantity }],
      status: 'draft',
      reason,
      requestedBy: req.user.id,
    });

    const result = await inventoryService.transferStock(
      String(transfer._id),
      { item, quantity, batchNumber, expiryDate, unitCost },
      req.user.id,
      req
    );

    res.status(201).json({
      data: {
        transfer,
        outboundMovements: result.outboundMovements,
        inboundMovements: result.inboundMovements,
      },
    });
  }
);

/* ==================== WAREHOUSE STOCK ==================== */
router.get(
  '/warehouse/:warehouseId/stock',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  validate([
    paramObjectId('warehouseId'),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: any, res: any) => {
    const { warehouseId } = req.params;
    const result = await inventoryService.getStockBalance(undefined, warehouseId, { page: req.query.page, limit: req.query.limit });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

/* ==================== ITEM STOCK ==================== */
router.get(
  '/item/:itemId/stock',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  validate([
    paramObjectId('itemId'),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: any, res: any) => {
    const { itemId } = req.params;
    const result = await inventoryService.getStockBalance(itemId, undefined, { page: req.query.page, limit: req.query.limit });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

/* ==================== ITEM STOCK LEDGER ==================== */
router.get(
  '/item/:itemId/ledger',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  validate([
    paramObjectId('itemId'),
    queryObjectId('warehouse'),
    query('type').optional({ values: 'falsy' }).isString().trim(),
    query('from').optional({ values: 'falsy' }).isISO8601().withMessage('تاريخ البداية غير صالح'),
    query('to').optional({ values: 'falsy' }).isISO8601().withMessage('تاريخ النهاية غير صالح'),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: any, res: any) => {
    const { itemId } = req.params;
    const { warehouse, type, from, to } = req.query;
    const result = await inventoryService.getStockLedger({
      item: itemId,
      warehouse: warehouse as string | undefined,
      type,
      from: from as string | undefined,
      to: to as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

/* ==================== BATCH EXPIRY REPORT ==================== */
router.get(
  '/batches/expiring',
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  validate([
    query('days').optional().isInt({ min: 1, max: 365 }).toInt(),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: any, res: any) => {
    const days = Number(req.query.days) || 30;
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const all = await inventoryService.getExpiringBatches(days);
    const total = all.length;
    const start = (page - 1) * limit;
    const data = all.slice(start, start + limit);
    res.json({
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  }
);

export default router;
