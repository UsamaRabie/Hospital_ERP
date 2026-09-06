import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Supplier from '../../models/Supplier';
import InventoryItem from '../../models/InventoryItem';
import Warehouse from '../../models/Warehouse';
import PurchaseOrder from '../../models/PurchaseOrder';
import GoodsReceipt from '../../models/GoodsReceipt';
import RFQ from '../../models/RFQ';
import SupplierQuotation from '../../models/SupplierQuotation';
import PurchaseReturn from '../../models/PurchaseReturn';
import SupplierInvoice from '../../models/SupplierInvoice';
import ProcurementBudget from '../../models/ProcurementBudget';
import SupplierEvaluation from '../../models/SupplierEvaluation';
import StockBatch from '../../models/StockBatch';
import Account from '../../models/Account';

import * as procurementService from '../procurementService';
import * as inventoryService from '../inventoryService';

const TEST_URI = 'mongodb://localhost:27017/dz-procurement-test';

let userId = '';
let supplierId = '';
let supplierId2 = '';
let itemId = '';
let whId = '';
let poId = '';
let rfqId = '';
let quotationId = '';
let quotationId2 = '';
let returnId = '';
let invoiceId = '';
let budgetId = '';
let evaluationId = '';

const req = { user: { id: userId } } as any;

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();

  const hashed = await bcrypt.hash('password123', 10);
  const user = await User.create({ name: 'Proc Test', email: 'proc@test.com', password: hashed, role: 'hospital_admin' });
  userId = String(user._id);
  req.user = { id: userId };

  const supplier = await Supplier.create({ code: 'SUP-001', name: 'مورد اختبار', nameAr: 'مورد اختبار', email: 'sup1@test.com', phone: '0500000000' });
  supplierId = String(supplier._id);
  const supplier2 = await Supplier.create({ code: 'SUP-002', name: 'مورد اختبار 2', nameAr: 'مورد اختبار 2', email: 'sup2@test.com', phone: '0500000001' });
  supplierId2 = String(supplier2._id);

  const item = await InventoryItem.create({ code: 'PRC-ITEM', name: 'صنف مشتريات', category: 'medication', unit: 'عبوة' });
  itemId = String(item._id);

  const wh = await Warehouse.create({ code: 'WH-PRC', name: 'مستودع مشتريات', type: 'pharmacy' });
  whId = String(wh._id);

  await inventoryService.receiveStock({ type: 'RECEIPT', item: itemId, warehouse: whId, quantity: 500, unitCost: 10, batchNumber: 'PRC-BATCH', expiryDate: '2027-12-31', performedBy: userId }, req);

  const po = await PurchaseOrder.create({
    poNumber: 'PO-TEST-001',
    supplier: supplierId,
    warehouse: new mongoose.Types.ObjectId(whId),
    createdBy: new mongoose.Types.ObjectId(userId),
    items: [{ item: itemId, orderedQuantity: 100, receivedQuantity: 100, remainingQuantity: 0, invoicedQuantity: 0, remainingInvoiceQuantity: 100, unitCost: 10, lineTotal: 1000 }],
    totals: { subtotal: 1000, taxTotal: 0, discount: 0, shipping: 0, total: 1000 },
    status: 'fully_received',
  });
  poId = String(po._id);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('RFQ lifecycle', () => {
  it('creates an RFQ with number and items', async () => {
    const rfq = await procurementService.createRFQ(
      {
        title: 'طلب عروض أجهزة',
        description: 'أجهزة طبية',
        responseDeadline: '2099-12-31',
        items: [{ inventoryItem: itemId, quantity: 10, unit: 'عبوة', targetPrice: 100 }],
        supplierIds: [supplierId, supplierId2],
      },
      req
    );
    rfqId = String(rfq._id);
    expect(rfq.rfqNumber).toMatch(/^RFQ-/);
    expect(rfq.status).toBe('draft');
    expect(rfq.suppliers).toHaveLength(2);
  });

  it('rejects empty items', async () => {
    await expect(
      procurementService.createRFQ({ title: 'x', responseDeadline: '2099-12-31', items: [] }, req)
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('issues an RFQ requiring suppliers', async () => {
    const issued = await procurementService.issueRFQ(rfqId, req);
    expect(issued.status).toBe('issued');
    expect(issued.issueDate).toBeTruthy();
  });

  it('rejects issuing a non-draft RFQ', async () => {
    await expect(procurementService.issueRFQ(rfqId, req)).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
  });

  it('adds and removes a supplier', async () => {
    const s3 = await Supplier.create({ code: 'SUP-003', name: 'مورد ثالث', nameAr: 'مورد ثالث', email: 'sup3@test.com', phone: '0500000002' });
    const added = await procurementService.addSupplierToRFQ(rfqId, String(s3._id), req);
    expect(added.suppliers).toHaveLength(3);
    const removed = await procurementService.removeSupplierFromRFQ(rfqId, String(s3._id), req);
    expect(removed.suppliers).toHaveLength(2);
  });

  it('rejects adding an already-added supplier', async () => {
    const fresh = await procurementService.createRFQ(
      { title: 'RFQ مكرر', responseDeadline: '2099-12-31', items: [{ inventoryItem: itemId, quantity: 5, unit: 'عبوة' }], supplierIds: [supplierId] },
      req
    );
    await expect(procurementService.addSupplierToRFQ(String(fresh._id), supplierId, req)).rejects.toMatchObject({ code: 'RFQ_SUPPLIER_ALREADY_ADDED' });
  });

  it('rejects removing a supplier on a non-active RFQ', async () => {
    const fresh = await procurementService.createRFQ(
      { title: 'RFQ إزالة', responseDeadline: '2099-12-31', items: [{ inventoryItem: itemId, quantity: 5, unit: 'عبوة' }], supplierIds: [supplierId] },
      req
    );
    await procurementService.issueRFQ(String(fresh._id), req);
    await procurementService.cancelRFQ(String(fresh._id), 'test', req);
    await expect(procurementService.removeSupplierFromRFQ(String(fresh._id), supplierId, req)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('cancels an RFQ', async () => {
    const rfq = await procurementService.cancelRFQ(rfqId, 'لا حاجة', req);
    expect(rfq.status).toBe('cancelled');
  });
});

describe('Supplier quotation lifecycle', () => {
  it('creates quotations and computes totals', async () => {
    const q1 = await procurementService.createSupplierQuotation(
      { rfqId, supplierId, validUntil: '2099-12-31', items: [{ inventoryItem: itemId, quantity: 10, unit: 'عبوة', unitPrice: 90 }] },
      req
    );
    quotationId = String(q1._id);
    expect(q1.quotationNumber).toMatch(/^QUO-/);
    expect(q1.totalAmount).toBe(900);
    expect(q1.status).toBe('draft');
  });

  it('rejects duplicate active quotation from same supplier', async () => {
    await expect(
      procurementService.createSupplierQuotation(
        { rfqId, supplierId, validUntil: '2099-12-31', items: [{ inventoryItem: itemId, quantity: 10, unit: 'عبوة', unitPrice: 95 }] },
        req
      )
    ).rejects.toMatchObject({ code: 'DUPLICATE_SUPPLIER_QUOTATION' });
  });

  it('submits a quotation', async () => {
    const q = await procurementService.submitSupplierQuotation(quotationId, req);
    expect(q.status).toBe('submitted');
  });

  it('creates and submits a competing quotation', async () => {
    const q2 = await procurementService.createSupplierQuotation(
      { rfqId, supplierId: supplierId2, validUntil: '2099-12-31', items: [{ inventoryItem: itemId, quantity: 10, unit: 'عبوة', unitPrice: 85 }] },
      req
    );
    quotationId2 = String(q2._id);
    expect(q2.status).toBe('draft');
    await procurementService.submitSupplierQuotation(String(q2._id), req);
  });

  it('selects the winning quotation and awards the RFQ', async () => {
    await procurementService.selectSupplierQuotation(quotationId2, req);
    const rfq = await RFQ.findById(rfqId);
    expect(rfq!.status).toBe('awarded');
    expect(String(rfq!.selectedSupplier)).toBe(supplierId2);
    const q1 = await SupplierQuotation.findById(quotationId);
    expect(q1!.status).toBe('rejected');
  });

  it('rejects a non-submitted quotation', async () => {
    const q3 = await procurementService.createSupplierQuotation(
      { rfqId, supplierId, validUntil: '2099-12-31', items: [{ inventoryItem: itemId, quantity: 5, unit: 'عبوة', unitPrice: 80 }] },
      req
    );
    await expect(procurementService.selectSupplierQuotation(String(q3._id), req)).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
  });

  it('compares quotations', async () => {
    const comparison = await procurementService.compareSupplierQuotations(rfqId);
    expect(comparison.quotations.length).toBeGreaterThan(0);
    expect(comparison.itemComparisons.length).toBeGreaterThan(0);
  });
});

describe('Purchase return lifecycle', () => {
  it('rejects return exceeding received quantity', async () => {
    await expect(
      procurementService.createPurchaseReturn({ purchaseOrderId: poId, reason: 'تلف', items: [{ inventoryItem: itemId, quantity: 200, unitPrice: 10 }] }, req)
    ).rejects.toMatchObject({ code: 'PURCHASE_RETURN_EXCEEDS_RECEIVED' });
  });

  it('creates and submits a purchase return', async () => {
    const ret = await procurementService.createPurchaseReturn({ purchaseOrderId: poId, reason: 'تلف', items: [{ inventoryItem: itemId, quantity: 10, unitPrice: 10 }] }, req);
    returnId = String(ret._id);
    expect(ret.returnNumber).toMatch(/^RET-/);
    expect(ret.totalAmount).toBe(100);
    expect(ret.status).toBe('draft');
    const submitted = await procurementService.submitPurchaseReturn(returnId, req);
    expect(submitted.status).toBe('submitted');
  });

  it('approves a submitted return', async () => {
    const approved = await procurementService.approvePurchaseReturn(returnId, userId, req);
    expect(approved.status).toBe('approved');
  });

  it('rejects approval of a non-submitted return', async () => {
    const ret = await procurementService.createPurchaseReturn({ purchaseOrderId: poId, reason: 'اختبار', items: [{ inventoryItem: itemId, quantity: 5, unitPrice: 10 }] }, req);
    await expect(procurementService.approvePurchaseReturn(String(ret._id), userId, req)).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
  });

  it('processes an approved return and reduces stock', async () => {
    const before = await StockBatch.findOne({ batchNumber: 'PRC-BATCH', item: itemId, warehouse: whId });
    const beforeQty = before!.availableQuantity;
    const processed = await procurementService.processPurchaseReturn(returnId, userId, req);
    expect(processed.status).toBe('processed');
    const after = await StockBatch.findOne({ batchNumber: 'PRC-BATCH', item: itemId, warehouse: whId });
    expect(after!.availableQuantity).toBe(beforeQty - 10);
  });

  it('cancels a draft return', async () => {
    const ret = await procurementService.createPurchaseReturn({ purchaseOrderId: poId, reason: 'إلغاء', items: [{ inventoryItem: itemId, quantity: 3, unitPrice: 10 }] }, req);
    const cancelled = await procurementService.cancelPurchaseReturn(String(ret._id), 'أخطأنا', req);
    expect(cancelled.status).toBe('cancelled');
  });
});

describe('Supplier invoice lifecycle', () => {
  it('creates a supplier invoice', async () => {
    const inv = await procurementService.createSupplierInvoice(
      { supplierId, purchaseOrderId: poId, totalAmount: 1000, subtotal: 1000, taxAmount: 0 },
      req
    );
    invoiceId = String(inv._id);
    expect(inv.invoiceNumber).toMatch(/^SINV-/);
    expect(inv.outstandingAmount).toBe(1000);
    expect(inv.status).toBe('draft');
  });

  it('matches an invoice against a PO', async () => {
    const result = await procurementService.matchSupplierInvoice(invoiceId, req);
    expect(result.invoice.status).toBe('matched');
    expect(result.invoice.matchingStatus).toBe('matched');
    expect(result.variance).toBeLessThan(1);
  });

  it('detects mismatch on large variance', async () => {
    const inv = await procurementService.createSupplierInvoice(
      { supplierId, purchaseOrderId: poId, totalAmount: 8000, subtotal: 8000, taxAmount: 0 },
      req
    );
    const result = await procurementService.matchSupplierInvoice(String(inv._id), req);
    expect(result.invoice.matchingStatus).toBe('mismatch');
  });

  it('approves and posts an invoice', async () => {
    const account = await Account.create({ code: '2010', name: 'Accounts Payable', nameAr: 'حساب دائن', type: 'liability', normalBalance: 'credit', level: 1 });
    await procurementService.approveSupplierInvoice(invoiceId, userId, req);
    const posted = await procurementService.postSupplierInvoice(invoiceId, userId, req);
    expect(posted.status).toBe('posted');
    const po = await PurchaseOrder.findById(poId);
    expect(po!.invoicedAmount).toBe(1000);
  });

  it('cannot cancel a posted invoice', async () => {
    await expect(procurementService.cancelSupplierInvoice(invoiceId, 'x', req)).rejects.toMatchObject({ code: 'SUPPLIER_INVOICE_ALREADY_POSTED' });
  });
});

describe('Procurement budget lifecycle', () => {
  it('creates a budget with computed remaining amount', async () => {
    const b = await procurementService.createProcurementBudget(
      { name: 'ميزانية 2026', fiscalYear: 2026, allocatedAmount: 100000, startDate: '2026-01-01', endDate: '2026-12-31' },
      req
    );
    budgetId = String(b._id);
    expect(b.budgetNumber).toMatch(/^PB-/);
    expect(b.remainingAmount).toBe(100000);
    expect(b.status).toBe('draft');
  });

  it('updates a draft budget', async () => {
    const updated = await procurementService.updateProcurementBudget(budgetId, { name: 'ميزانية مشتريات 2026' }, req);
    expect(updated.name).toBe('ميزانية مشتريات 2026');
  });

  it('rejects updating an active budget', async () => {
    await procurementService.activateProcurementBudget(budgetId, req);
    await expect(procurementService.updateProcurementBudget(budgetId, { name: 'x' }, req)).rejects.toMatchObject({ code: 'BUDGET_INACTIVE' });
  });

  it('closes an active budget', async () => {
    const closed = await procurementService.closeProcurementBudget(budgetId, req);
    expect(closed.status).toBe('closed');
  });
});

describe('Supplier evaluation', () => {
  it('creates an evaluation with weighted overall score', async () => {
    const ev = await procurementService.createSupplierEvaluation(
      { supplierId, qualityScore: 90, deliveryScore: 80, priceScore: 70, serviceScore: 85, complianceScore: 95 },
      req
    );
    evaluationId = String(ev._id);
    expect(ev.evaluationNumber).toMatch(/^SEV-/);
    // weighted: 90*.30 + 80*.25 + 70*.20 + 85*.15 + 95*.10 = 83.25
    expect(ev.overallScore).toBe(83.25);
  });

  it('rejects out-of-range scores', async () => {
    await expect(
      procurementService.createSupplierEvaluation({ supplierId, qualityScore: 150, deliveryScore: 80, priceScore: 70, serviceScore: 85, complianceScore: 95 }, req)
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('Supplier performance & analytics', () => {
  it('returns enhanced supplier performance', async () => {
    const perf = await procurementService.getEnhancedSupplierPerformance(supplierId);
    expect(perf.metrics.totalOrders).toBeGreaterThanOrEqual(1);
    expect(perf.metrics.averageScores).toBeTruthy();
  });

  it('returns procurement dashboard aggregates', async () => {
    const activeBudget = await procurementService.createProcurementBudget(
      { name: 'ميزانية نشطة', fiscalYear: 2026, allocatedAmount: 5000, startDate: '2026-01-01', endDate: '2026-12-31' },
      req
    );
    await procurementService.activateProcurementBudget(String(activeBudget._id), req);
    const dash = await procurementService.getProcurementDashboard();
    expect(dash.purchaseOrders.total).toBeGreaterThanOrEqual(1);
    expect(dash.supplierInvoices.total).toBeGreaterThanOrEqual(1);
    expect(dash.budgets).toBeTruthy();
  });

  it('returns spend analytics', async () => {
    const spend = await procurementService.getProcurementSpendAnalytics();
    expect(spend).toHaveProperty('totalSpend');
    expect(spend.totalSpend).toBeGreaterThanOrEqual(0);
  });

  it('returns variance analytics', async () => {
    const variance = await procurementService.getProcurementVarianceAnalytics();
    expect(variance.totalInvoices).toBeGreaterThanOrEqual(1);
    expect(variance.byStatus.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Validation helpers', () => {
  it('rejects invalid quantities via createRFQ', async () => {
    await expect(
      procurementService.createRFQ({ title: 'x', responseDeadline: '2099-12-31', items: [{ inventoryItem: itemId, quantity: 0, unit: 'عبوة' }] }, req)
    ).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
  });
});
