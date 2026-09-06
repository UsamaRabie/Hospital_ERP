import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import InventoryItem from '../../models/InventoryItem';
import Warehouse from '../../models/Warehouse';
import StockBatch from '../../models/StockBatch';
import StockMovement from '../../models/StockMovement';
import Supplier from '../../models/Supplier';
import PurchaseRequest from '../../models/PurchaseRequest';
import PurchaseOrder from '../../models/PurchaseOrder';
import GoodsReceipt from '../../models/GoodsReceipt';
import StockTransfer from '../../models/StockTransfer';
import FinancialTransaction from '../../models/FinancialTransaction';

import {
  receiveStock,
  deductStock,
  adjustStock,
  getStockBalance,
  getStockLedger,
  getLowStockItems,
  getExpiringBatches,
} from '../inventoryService';

const TEST_URI = 'mongodb://localhost:27017/dz-inventory-test';

let userId = '';
let medicineId = '';
let warehouseId = '';
let secondWarehouseId = '';
const req = { user: { id: '' } };

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    InventoryItem.syncIndexes(),
    Warehouse.syncIndexes(),
    StockBatch.syncIndexes(),
    StockMovement.syncIndexes(),
    Supplier.syncIndexes(),
    PurchaseRequest.syncIndexes(),
    PurchaseOrder.syncIndexes(),
    GoodsReceipt.syncIndexes(),
    StockTransfer.syncIndexes(),
    FinancialTransaction.syncIndexes(),
  ]);

  const user = await User.create({
    name: 'مستخدم اختبار',
    email: 'inv-test@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'inventory_manager',
  });
  userId = String(user._id);
  req.user.id = userId;

  const med = await InventoryItem.create({
    code: 'INV-MED-001',
    name: 'دواء اختبار',
    category: 'medication',
    unit: 'قرص',
    reorderLevel: 10,
    reorderQuantity: 50,
  });
  medicineId = String(med._id);

  const wh = await Warehouse.create({
    code: 'WH-TEST-01',
    name: 'مستودع اختبار',
    type: 'pharmacy',
  });
  warehouseId = String(wh._id);

  const wh2 = await Warehouse.create({
    code: 'WH-TEST-02',
    name: 'مستودع اختبار ثاني',
    type: 'pharmacy',
  });
  secondWarehouseId = String(wh2._id);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('receiveStock', () => {
  it('creates a new batch with correct quantities', async () => {
    const { movements, batch } = await receiveStock(
      {
        type: 'RECEIPT',
        item: medicineId,
        warehouse: warehouseId,
        batchNumber: 'BATCH-001',
        quantity: 50,
        unitCost: 10,
      },
      req
    );

    expect(batch).toBeDefined();
    expect(batch.receivedQuantity).toBe(50);
    expect(batch.availableQuantity).toBe(50);
    expect(batch.batchNumber).toBe('BATCH-001');
    expect(batch.unitCost).toBe(10);
    expect(String(batch.item)).toBe(medicineId);
    expect(String(batch.warehouse)).toBe(warehouseId);
    expect(batch.status).toBe('active');

    expect(movements).toHaveLength(1);
    expect(movements[0].type).toBe('RECEIPT');
    expect(movements[0].quantity).toBe(50);
    expect(String(movements[0].performedBy)).toBe(userId);
  });

  it('increments existing batch on second receipt same batchNumber', async () => {
    const { batch: batch1 } = await receiveStock({
      type: 'RECEIPT',
      item: medicineId,
      warehouse: warehouseId,
      batchNumber: 'BATCH-INC',
      quantity: 30,
      unitCost: 12,
    }, req);
    expect(batch1.receivedQuantity).toBe(30);
    expect(batch1.availableQuantity).toBe(30);

    const { batch: batch2 } = await receiveStock({
      type: 'RECEIPT',
      item: medicineId,
      warehouse: warehouseId,
      batchNumber: 'BATCH-INC',
      quantity: 20,
      unitCost: 12,
    }, req);
    expect(String(batch1._id)).toBe(String(batch2._id));
    expect(batch2.receivedQuantity).toBe(50);
    expect(batch2.availableQuantity).toBe(50);

    const totalMovements = await StockMovement.countDocuments({ batch: batch2._id });
    expect(totalMovements).toBe(2);
  });

  it('rejects inactive item', async () => {
    const inactiveItem = await InventoryItem.create({
      code: 'INV-INACTIVE',
      name: 'صنف غير نشط',
      category: 'medication',
      unit: 'قرص',
      isActive: false,
    });

    await expect(
      receiveStock({
        type: 'RECEIPT',
        item: String(inactiveItem._id),
        warehouse: warehouseId,
        quantity: 10,
        unitCost: 5,
      }, req)
    ).rejects.toMatchObject({ code: 'ITEM_INACTIVE' });
  });

  it('rejects inactive warehouse', async () => {
    const inactiveWh = await Warehouse.create({
      code: 'WH-INACTIVE',
      name: 'مستودع غير نشط',
      type: 'storage',
      isActive: false,
    });

    await expect(
      receiveStock({
        type: 'RECEIPT',
        item: medicineId,
        warehouse: String(inactiveWh._id),
        quantity: 10,
        unitCost: 5,
      }, req)
    ).rejects.toMatchObject({ code: 'WAREHOUSE_INACTIVE' });
  });

  it('rejects invalid quantity (0, negative, decimal)', async () => {
    for (const bad of [0, -5, 2.5]) {
      await expect(
        receiveStock({
          type: 'RECEIPT',
          item: medicineId,
          warehouse: warehouseId,
          quantity: bad,
          unitCost: 5,
        }, req)
      ).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
    }
  });
});

describe('deductStock', () => {
  let deductItemId = '';
  let deductWarehouseId = '';

  beforeAll(async () => {
    const item = await InventoryItem.create({
      code: 'INV-DEDUCT',
      name: 'صنف صرف اختبار',
      category: 'medication',
      unit: 'عبوة',
    });
    deductItemId = String(item._id);

    const wh = await Warehouse.create({
      code: 'WH-DEDUCT',
      name: 'مستودع صرف',
      type: 'pharmacy',
    });
    deductWarehouseId = String(wh._id);

    await receiveStock({
      type: 'RECEIPT',
      item: deductItemId,
      warehouse: deductWarehouseId,
      batchNumber: 'DED-BATCH-A',
      quantity: 40,
      unitCost: 8,
      expiryDate: '2026-12-31',
    }, req);

    await receiveStock({
      type: 'RECEIPT',
      item: deductItemId,
      warehouse: deductWarehouseId,
      batchNumber: 'DED-BATCH-B',
      quantity: 30,
      unitCost: 10,
      expiryDate: '2027-06-30',
    }, req);
  });

  it('deducts via FEFO across multiple batches', async () => {
    const { movements, batchAllocations } = await deductStock(
      {
        type: 'DISPENSE',
        item: deductItemId,
        warehouse: deductWarehouseId,
        quantity: 55,
      },
      req
    );

    expect(batchAllocations.length).toBeGreaterThanOrEqual(2);
    expect(batchAllocations[0].batchNumber).toBe('DED-BATCH-A');
    expect(batchAllocations[0].quantity).toBe(40);
    expect(batchAllocations[1].quantity).toBe(15);
    expect(movements.length).toBe(batchAllocations.length);

    const totalDeducted = batchAllocations.reduce((s, a) => s + a.quantity, 0);
    expect(totalDeducted).toBe(55);

    const batchA = await StockBatch.findOne({ batchNumber: 'DED-BATCH-A', item: deductItemId, warehouse: deductWarehouseId });
    expect(batchA!.availableQuantity).toBe(0);
  });

  it('rejects when insufficient stock', async () => {
    const item = await InventoryItem.create({
      code: 'INV-INSUFF',
      name: 'صنف غير كافٍ',
      category: 'medication',
      unit: 'علبة',
    });
    const wh = await Warehouse.create({
      code: 'WH-INSUFF',
      name: 'مستودع غير كافٍ',
      type: 'pharmacy',
    });

    await receiveStock({
      type: 'RECEIPT',
      item: String(item._id),
      warehouse: String(wh._id),
      quantity: 5,
      unitCost: 3,
    }, req);

    await expect(
      deductStock({
        type: 'DISPENSE',
        item: String(item._id),
        warehouse: String(wh._id),
        quantity: 10,
      }, req)
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
  });

  it('marks batch as depleted when quantity reaches 0', async () => {
    const depleted = await StockBatch.findOne({ batchNumber: 'DED-BATCH-A', item: deductItemId, warehouse: deductWarehouseId });
    expect(depleted!.status).toBe('depleted');
    expect(depleted!.availableQuantity).toBe(0);
  });
});

describe('adjustStock', () => {
  let adjItemId = '';
  let adjWarehouseId = '';

  beforeAll(async () => {
    const item = await InventoryItem.create({
      code: 'INV-ADJ',
      name: 'صنف تعديل اختبار',
      category: 'medication',
      unit: 'قطعة',
    });
    adjItemId = String(item._id);

    const wh = await Warehouse.create({
      code: 'WH-ADJ',
      name: 'مستودع تعديل',
      type: 'pharmacy',
    });
    adjWarehouseId = String(wh._id);
  });

  it('adjustment in creates/updates batch', async () => {
    const result = await adjustStock(
      {
        type: 'ADJUSTMENT_IN',
        item: adjItemId,
        warehouse: adjWarehouseId,
        direction: 'in',
        batchNumber: 'ADJ-BATCH',
        quantity: 25,
        unitCost: 7,
      },
      req
    );

    expect(result.batch).toBeDefined();
    expect(result.batch!.availableQuantity).toBe(25);
    expect(result.batch!.receivedQuantity).toBe(25);
    expect(result.movements).toHaveLength(1);
    expect(result.movements[0].type).toBe('ADJUSTMENT_IN');
  });

  it('adjustment out with guard works', async () => {
    const result = await adjustStock(
      {
        type: 'ADJUSTMENT_OUT',
        item: adjItemId,
        warehouse: adjWarehouseId,
        direction: 'out',
        quantity: 10,
        unitCost: 7,
      },
      req
    );

    expect(result.batchAllocations).toBeDefined();
    expect(result.batchAllocations!.length).toBeGreaterThanOrEqual(1);
    expect(result.batchAllocations![0].quantity).toBe(10);

    const batch = await StockBatch.findOne({ batchNumber: 'ADJ-BATCH', item: adjItemId, warehouse: adjWarehouseId });
    expect(batch!.availableQuantity).toBe(15);
  });

  it('adjustment out rejects when insufficient', async () => {
    await expect(
      adjustStock({
        type: 'ADJUSTMENT_OUT',
        item: adjItemId,
        warehouse: adjWarehouseId,
        direction: 'out',
        quantity: 999,
        unitCost: 7,
      }, req)
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
  });
});

describe('getStockBalance', () => {
  let balItemId = '';
  let balWarehouseId = '';

  beforeAll(async () => {
    const item = await InventoryItem.create({
      code: 'INV-BAL',
      name: 'صنف رصيد اختبار',
      category: 'medication',
      unit: 'شراب',
    });
    balItemId = String(item._id);

    const wh = await Warehouse.create({
      code: 'WH-BAL',
      name: 'مستودع رصيد',
      type: 'pharmacy',
    });
    balWarehouseId = String(wh._id);

    await receiveStock({
      type: 'RECEIPT',
      item: balItemId,
      warehouse: balWarehouseId,
      batchNumber: 'BAL-A',
      quantity: 40,
      unitCost: 6,
    }, req);

    await receiveStock({
      type: 'RECEIPT',
      item: balItemId,
      warehouse: balWarehouseId,
      batchNumber: 'BAL-B',
      quantity: 60,
      unitCost: 8,
    }, req);
  });

  it('returns aggregated balance across batches', async () => {
    const result = await getStockBalance(balItemId, balWarehouseId, { page: 1, limit: 10 });

    expect(result.data).toHaveLength(1);
    const entry = result.data[0];
    expect(entry.totalAvailable).toBe(100);
    expect(entry.totalReceived).toBe(100);
    expect(entry.batches).toHaveLength(2);
    expect(String(entry.item._id)).toBe(balItemId);
    expect(String(entry.warehouse._id)).toBe(balWarehouseId);
  });

  it('filters by item and/or warehouse', async () => {
    const otherItem = await InventoryItem.create({
      code: 'INV-BAL-OTHER',
      name: 'صنف آخر',
      category: 'medication',
      unit: 'علبة',
    });
    await receiveStock({
      type: 'RECEIPT',
      item: String(otherItem._id),
      warehouse: balWarehouseId,
      quantity: 20,
      unitCost: 5,
    }, req);

    const byItem = await getStockBalance(balItemId, undefined, { page: 1, limit: 10 });
    expect(byItem.data.every((d) => String(d.item._id) === balItemId)).toBe(true);

    const byWarehouse = await getStockBalance(undefined, balWarehouseId, { page: 1, limit: 10 });
    expect(byWarehouse.data.every((d) => String(d.warehouse._id) === balWarehouseId)).toBe(true);
    expect(byWarehouse.data.length).toBeGreaterThanOrEqual(2);
  });
});

describe('getStockLedger', () => {
  let ledgerItemId = '';
  let ledgerWarehouseId = '';

  beforeAll(async () => {
    const item = await InventoryItem.create({
      code: 'INV-LEDGER',
      name: 'صنف دفتر اختبار',
      category: 'medication',
      unit: '낱장',
    });
    ledgerItemId = String(item._id);

    const wh = await Warehouse.create({
      code: 'WH-LEDGER',
      name: 'مستودع دفتر',
      type: 'pharmacy',
    });
    ledgerWarehouseId = String(wh._id);

    await receiveStock({
      type: 'RECEIPT',
      item: ledgerItemId,
      warehouse: ledgerWarehouseId,
      quantity: 100,
      unitCost: 4,
    }, req);

    await deductStock({
      type: 'DISPENSE',
      item: ledgerItemId,
      warehouse: ledgerWarehouseId,
      quantity: 20,
    }, req);
  });

  it('returns movements sorted by date desc', async () => {
    const result = await getStockLedger({
      item: ledgerItemId,
      warehouse: ledgerWarehouseId,
      page: 1,
      limit: 10,
    });

    expect(result.data.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < result.data.length; i++) {
      const prev = new Date(result.data[i - 1].createdAt).getTime();
      const curr = new Date(result.data[i].createdAt).getTime();
      expect(prev).toBeGreaterThanOrEqual(curr);
    }
  });

  it('filters by type', async () => {
    const receipts = await getStockLedger({
      item: ledgerItemId,
      warehouse: ledgerWarehouseId,
      type: 'RECEIPT',
      page: 1,
      limit: 10,
    });
    expect(receipts.data.every((m) => m.type === 'RECEIPT')).toBe(true);

    const dispenses = await getStockLedger({
      item: ledgerItemId,
      warehouse: ledgerWarehouseId,
      type: 'DISPENSE',
      page: 1,
      limit: 10,
    });
    expect(dispenses.data.every((m) => m.type === 'DISPENSE')).toBe(true);
  });
});

describe('getLowStockItems', () => {
  it('returns items where available <= reorderLevel', async () => {
    const item = await InventoryItem.create({
      code: 'INV-LOW',
      name: 'صنف مخزون منخفض',
      category: 'medication',
      unit: 'علبة',
      reorderLevel: 20,
      reorderQuantity: 100,
    });
    const wh = await Warehouse.create({
      code: 'WH-LOW',
      name: 'مستودع منخفض',
      type: 'pharmacy',
    });

    await receiveStock({
      type: 'RECEIPT',
      item: String(item._id),
      warehouse: String(wh._id),
      quantity: 15,
      unitCost: 3,
    }, req);

    const result = await getLowStockItems({ page: 1, limit: 50 });
    const found = result.data.find(
      (d) => String(d.item._id) === String(item._id) && String(d.warehouse._id) === String(wh._id)
    );
    expect(found).toBeDefined();
    expect(found!.available).toBeLessThanOrEqual(found!.reorderLevel);
  });
});

describe('getExpiringBatches', () => {
  it('returns batches expiring within N days', async () => {
    const item = await InventoryItem.create({
      code: 'INV-EXP',
      name: 'صنف قارب انتهاء',
      category: 'medication',
      unit: 'علبة',
    });
    const wh = await Warehouse.create({
      code: 'WH-EXP',
      name: 'مستودع انتهاء',
      type: 'pharmacy',
    });

    const soon = new Date();
    soon.setDate(soon.getDate() + 10);

    await receiveStock({
      type: 'RECEIPT',
      item: String(item._id),
      warehouse: String(wh._id),
      batchNumber: 'EXP-SOON',
      quantity: 25,
      unitCost: 5,
      expiryDate: soon.toISOString(),
    }, req);

    const far = new Date();
    far.setDate(far.getDate() + 365);
    await receiveStock({
      type: 'RECEIPT',
      item: String(item._id),
      warehouse: String(wh._id),
      batchNumber: 'EXP-FAR',
      quantity: 25,
      unitCost: 5,
      expiryDate: far.toISOString(),
    }, req);

    const expiring = await getExpiringBatches(30);
    const found = expiring.find(
      (b: any) => b.batchNumber === 'EXP-SOON' && String(b.item?._id ?? b.item) === String(item._id)
    );
    expect(found).toBeDefined();

    const notFound = expiring.find((b: any) => b.batchNumber === 'EXP-FAR');
    expect(notFound).toBeUndefined();
  });
});
