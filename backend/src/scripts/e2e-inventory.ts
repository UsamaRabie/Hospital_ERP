/**
 * E2E PROOF — Inventory & Procurement (Phase 9)
 * =================================================
 * Runs against a LIVE server. Proves:
 *   - Supplier CRUD lifecycle
 *   - Warehouse setup (direct DB)
 *   - Stock receive / deduct / adjust / transfer
 *   - Purchase Request draft → submit → approve
 *   - Purchase Order create → issue
 *   - Goods Receipt create → post (stock + FinancialTransaction)
 *   - Stock Movement ledger + balance endpoints
 *   - Low-stock / expiring batch surfacing
 *   - RBAC enforcement (401 / 403)
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 */
import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const E2E_MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `INV-E2E-${Date.now()}`;
const STAMP = Date.now();

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`[  PASS  ] ${name}`);
  } else {
    fail++;
    console.log(`[  FAIL  ] ${name}${detail !== undefined ? `: ${JSON.stringify(detail).slice(0, 220)}` : ''}`);
  }
}

function client(token?: string): AxiosInstance {
  return axios.create({
    baseURL: API,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    validateStatus: () => true,
  });
}

async function loginAs(email: string, password = 'Admin@123456'): Promise<string> {
  const res = await axios.post(`${API}/auth/login`, { email, password });
  if (!res.data?.token) throw new Error(`login failed ${email}: ${JSON.stringify(res.data).slice(0, 120)}`);
  return res.data.token;
}

/* ─── Deterministic IDs for seeded fixtures ─────────────────────────── */
const ITEM_CODE = `E2E-ITEM-${STAMP % 100000}`;
const WH_CODE_A = `E2E-WHA-${STAMP % 100000}`;
const WH_CODE_B = `E2E-WHB-${STAMP % 100000}`;
const LOW_STOCK_ITEM_CODE = `E2E-LOW-${STAMP % 100000}`;

async function main(): Promise<void> {
  await mongoose.connect(E2E_MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  INVENTORY & PROCUREMENT E2E');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: InventoryItem } = await import('../models/InventoryItem');
  const { default: Warehouse } = await import('../models/Warehouse');
  const { default: StockBatch } = await import('../models/StockBatch');
  const { default: StockMovement } = await import('../models/StockMovement');
  const { default: Supplier } = await import('../models/Supplier');
  const { default: PurchaseRequest } = await import('../models/PurchaseRequest');
  const { default: PurchaseOrder } = await import('../models/PurchaseOrder');
  const { default: GoodsReceipt } = await import('../models/GoodsReceipt');
  const { default: StockTransfer } = await import('../models/StockTransfer');
  const { default: FinancialTransaction } = await import('../models/FinancialTransaction');

  /* ── Seed test users directly in DB ────────────────────────────── */
  console.log('▶ SECTION 0 — fixtures');
  const mkUser = async (role: string, name: string, perms: string[] = []): Promise<{ id: string; email: string }> => {
    const email = `${TAG.toLowerCase()}-${role}-${Math.random().toString(36).slice(2, 7)}@test.local`;
    const u = await User.create({ name, email, password: 'Admin@123456', role, isVerified: true, isActive: true });
    return { id: String(u._id), email };
  };

  const adminU = await mkUser('hospital_admin', 'مدير المستودع');
  const nurseU = await mkUser('nurse', 'ممرض تجريبي');
  const patientU = await mkUser('patient', 'مريض تجريبي');

  /* Seed inventory items */
  const mainItem = await InventoryItem.create({
    code: ITEM_CODE,
    name: `صنف اختبار ${TAG}`,
    category: 'medication',
    unit: 'قرص',
    reorderLevel: 50,
    reorderQuantity: 200,
    isActive: true,
    isStockTracked: true,
    createdBy: adminU.id,
  });
  const itemId = String(mainItem._id);

  const lowItem = await InventoryItem.create({
    code: LOW_STOCK_ITEM_CODE,
    name: `صنف منخفض ${TAG}`,
    category: 'medical_supply',
    unit: 'زوج',
    reorderLevel: 20,
    reorderQuantity: 100,
    isActive: true,
    isStockTracked: true,
    createdBy: adminU.id,
  });
  const lowItemId = String(lowItem._id);

  /* Seed warehouses */
  const whA = await Warehouse.create({ code: WH_CODE_A, name: `مستودع أ ${TAG}`, type: 'pharmacy', isActive: true });
  const whIdA = String(whA._id);
  const whB = await Warehouse.create({ code: WH_CODE_B, name: `مستودع ب ${TAG}`, type: 'storage', isActive: true });
  const whIdB = String(whB._id);

  const adminToken = await loginAs(adminU.email);
  const admin = client(adminToken);

  const nurseToken = await loginAs(nurseU.email);
  const nurse = client(nurseToken);

  const patientToken = await loginAs(patientU.email, 'Admin@123456');
  const patient = client(patientToken);

  let unauthed = client();

  /* ================================================================== */
  /* SECTION 1 — Authentication                                         */
  /* ================================================================== */
  console.log('▶ SECTION 1 — authentication');
  check('login as hospital_admin returns token', !!adminToken);

  let r = await unauthed.get('/inventory/stock');
  check('401 without token', r.status === 401, r.status);

  r = await nurse.get('/procurement/suppliers');
  check('403 nurse without supplier.view', r.status === 403, r.status);

  r = await patient.get('/inventory/stock');
  check('403 patient without inventory.view', r.status === 403, r.status);

  /* ================================================================== */
  /* SECTION 2 — Supplier CRUD                                          */
  /* ================================================================== */
  console.log('▶ SECTION 2 — supplier CRUD');
  const supName = `مورد ${TAG}`;
  r = await admin.post('/procurement/suppliers', {
    name: supName,
    contactPerson: 'محمد',
    email: `${TAG.toLowerCase()}@supplier.test`,
    phone: '+966500000000',
    address: 'الرياض',
    paymentTerms: '30 يوم',
    rating: 4.5,
  });
  check('create supplier → 201', r.status === 201, { s: r.status, d: r.data });
  const supplierId: string = r.data?.data?._id ?? r.data?.data?.id;
  check('supplier has code', !!r.data?.data?.code, r.data?.data?.code);

  r = await admin.get('/procurement/suppliers');
  check('list suppliers returns data', r.status === 200 && Array.isArray(r.data?.data), r.status);

  r = await admin.get(`/procurement/suppliers/${supplierId}`);
  check('get supplier by ID', r.status === 200 && r.data?.data?._id === supplierId, r.status);

  r = await admin.put(`/procurement/suppliers/${supplierId}`, { name: `${supName} محدث`, rating: 4.8 });
  check('update supplier name', r.status === 200 && r.data?.data?.name?.includes('محدث'), r.data?.data?.name);

  r = await admin.patch(`/procurement/suppliers/${supplierId}/toggle-active`, { isActive: false });
  check('deactivate supplier', r.status === 200 && r.data?.data?.isActive === false, r.data?.data?.isActive);

  r = await admin.patch(`/procurement/suppliers/${supplierId}/toggle-active`, { isActive: true });
  check('reactivate supplier', r.status === 200 && r.data?.data?.isActive === true, r.data?.data?.isActive);

  r = await admin.get(`/procurement/suppliers/${supplierId}/performance`);
  check('supplier performance (empty initially)', r.status === 200 && r.data?.data?.metrics?.totalOrders === 0, r.data?.data?.metrics);

  r = await nurse.post('/procurement/suppliers', { name: 'مورد رفض', phone: '123' });
  check('nurse CANNOT create supplier (403)', r.status === 403, r.status);

  /* duplicate name */
  r = await admin.post('/procurement/suppliers', { name: supName, phone: '12345' });
  check('duplicate supplier name → 409', r.status === 409, r.status);

  /* ================================================================== */
  /* SECTION 3 — Stock Receipt                                          */
  /* ================================================================== */
  console.log('▶ SECTION 3 — stock receipt');
  r = await admin.post('/inventory/receive', {
    item: itemId,
    warehouse: whIdA,
    quantity: 100,
    unitCost: 15,
    batchNumber: `BATCH-${STAMP}`,
    reason: 'إدخال أولي',
  });
  check('receive 100 units → 201', r.status === 201, { s: r.status, d: r.data });
  const receiveMovements = r.data?.data?.movements;
  const receiveBatch = r.data?.data?.batch;
  check('batch created', !!receiveBatch, receiveBatch);
  check('batch availableQuantity = 100', receiveBatch?.availableQuantity === 100, receiveBatch?.availableQuantity);

  /* verify via stock balance endpoint */
  r = await admin.get('/inventory/stock', { params: { item: itemId, warehouse: whIdA } });
  const balanceRows = r.data?.data ?? [];
  const myBalance = balanceRows.find((b: any) => b.item?._id === itemId);
  check('stock balance shows 100', myBalance?.totalAvailable === 100, myBalance?.totalAvailable);

  /* ================================================================== */
  /* SECTION 4 — Stock Deduction                                        */
  /* ================================================================== */
  console.log('▶ SECTION 4 — stock deduction');
  r = await admin.post('/inventory/deduct', {
    item: itemId,
    warehouse: whIdA,
    quantity: 30,
    reason: 'استهلاك جرعي',
  });
  check('deduct 30 CONSUMPTION → 200', r.status === 200, { s: r.status, d: r.data });
  const deductAllocs = r.data?.data?.batchAllocations;
  check('FEFO allocations returned', Array.isArray(deductAllocs) && deductAllocs.length > 0, deductAllocs?.length);

  r = await admin.get('/inventory/stock', { params: { item: itemId, warehouse: whIdA } });
  const balAfterDeduct = (r.data?.data ?? []).find((b: any) => b.item?._id === itemId);
  check('stock balance = 70 after deducting 30', balAfterDeduct?.totalAvailable === 70, balAfterDeduct?.totalAvailable);

  /* attempt over-deduct */
  r = await admin.post('/inventory/deduct', {
    item: itemId,
    warehouse: whIdA,
    quantity: 200,
    reason: 'محاولة خصم غير كافية',
  });
  check('deduct 200 → INSUFFICIENT_STOCK 400', r.status === 400, r.status);

  /* ================================================================== */
  /* SECTION 5 — Stock Adjustment                                       */
  /* ================================================================== */
  console.log('▶ SECTION 5 — stock adjustment');
  r = await admin.post('/inventory/adjust', {
    item: itemId,
    warehouse: whIdA,
    direction: 'in',
    quantity: 50,
    unitCost: 16,
    reason: 'جرد إيجابي',
  });
  check('adjust IN +50 → 200', r.status === 200, { s: r.status });

  r = await admin.post('/inventory/adjust', {
    item: itemId,
    warehouse: whIdA,
    direction: 'out',
    quantity: 20,
    unitCost: 15,
    reason: 'جرد سلبي',
  });
  check('adjust OUT -20 → 200', r.status === 200, { s: r.status });

  r = await admin.get('/inventory/stock', { params: { item: itemId, warehouse: whIdA } });
  const balAfterAdj = (r.data?.data ?? []).find((b: any) => b.item?._id === itemId);
  /* 100 received - 30 deducted + 50 adj_in - 20 adj_out = 100 */
  check('final balance = 100 after adjust (70+50-20)', balAfterAdj?.totalAvailable === 100, balAfterAdj?.totalAvailable);

  /* ================================================================== */
  /* SECTION 6 — Stock Transfer                                         */
  /* ================================================================== */
  console.log('▶ SECTION 6 — stock transfer');
  r = await admin.post('/inventory/transfer', {
    fromWarehouse: whIdA,
    toWarehouse: whIdB,
    item: itemId,
    quantity: 25,
    unitCost: 15,
    reason: 'نقل بين المستودعين',
  });
  check('transfer 25 units A→B → 201', r.status === 201, { s: r.status, d: r.data });
  check('outbound + inbound movements', Array.isArray(r.data?.data?.outboundMovements) && Array.isArray(r.data?.data?.inboundMovements), r.data?.data);

  r = await admin.get('/inventory/stock', { params: { item: itemId, warehouse: whIdA } });
  const srcBal = (r.data?.data ?? []).find((b: any) => b.item?._id === itemId);
  check('source warehouse balance = 75 (100-25)', srcBal?.totalAvailable === 75, srcBal?.totalAvailable);

  r = await admin.get('/inventory/stock', { params: { item: itemId, warehouse: whIdB } });
  const dstBal = (r.data?.data ?? []).find((b: any) => b.item?._id === itemId);
  check('dest warehouse balance = 25', dstBal?.totalAvailable === 25, dstBal?.totalAvailable);

  /* transfer to same warehouse → 400 */
  r = await admin.post('/inventory/transfer', {
    fromWarehouse: whIdA,
    toWarehouse: whIdA,
    item: itemId,
    quantity: 10,
  });
  check('same warehouse transfer → 400', r.status === 400, r.status);

  /* ================================================================== */
  /* SECTION 7 — Purchase Request lifecycle                             */
  /* ================================================================== */
  console.log('▶ SECTION 7 — purchase request lifecycle');
  r = await admin.post('/procurement/purchase-requests', {
    lines: [{ item: itemId, quantity: 200, unitCost: 15, urgency: 'urgent' }],
    warehouse: whIdA,
    notes: `طلب شراء ${TAG}`,
  });
  check('create PR → 201', r.status === 201, { s: r.status, d: r.data });
  const prId: string = r.data?.data?._id ?? r.data?.data?.id;
  check('PR number exists', !!r.data?.data?.requestNumber, r.data?.data?.requestNumber);
  check('PR starts in draft', r.data?.data?.status === 'draft', r.data?.data?.status);

  r = await admin.patch(`/procurement/purchase-requests/${prId}/submit`);
  check('submit PR → submitted', r.status === 200 && r.data?.data?.status === 'submitted', r.data?.data?.status);

  r = await admin.patch(`/procurement/purchase-requests/${prId}/submit`);
  check('re-submit PR → 409 INVALID_STATUS_TRANSITION', r.status === 409, r.status);

  r = await admin.patch(`/procurement/purchase-requests/${prId}/approve`);
  check('approve PR → approved', r.status === 200 && r.data?.data?.status === 'approved', r.data?.data?.status);

  r = await admin.get('/procurement/purchase-requests', { params: { status: 'approved' } });
  const approvedPRs = r.data?.data ?? [];
  check('list approved PRs contains ours', approvedPRs.some((p: any) => (p._id ?? p.id) === prId), approvedPRs.length);

  /* create a PR to reject */
  r = await admin.post('/procurement/purchase-requests', {
    lines: [{ item: itemId, quantity: 50, unitCost: 15 }],
    warehouse: whIdA,
  });
  const prRejectId: string = r.data?.data?._id ?? r.data?.data?.id;
  await admin.patch(`/procurement/purchase-requests/${prRejectId}/submit`);
  r = await admin.patch(`/procurement/purchase-requests/${prRejectId}/reject`, { reason: 'غير مطلوب' });
  check('reject PR → rejected', r.status === 200 && r.data?.data?.status === 'rejected', r.data?.data?.status);

  /* nurse cannot create PR (no procurement.create_request) */
  r = await nurse.post('/procurement/purchase-requests', {
    lines: [{ item: itemId, quantity: 10, unitCost: 15 }],
    warehouse: whIdA,
  });
  check('nurse CANNOT create PR (403)', r.status === 403, r.status);

  /* ================================================================== */
  /* SECTION 8 — Purchase Order lifecycle                               */
  /* ================================================================== */
  console.log('▶ SECTION 8 — purchase order lifecycle');
  r = await admin.post('/procurement/purchase-orders', {
    supplierId,
    lines: [{ item: itemId, quantity: 100, unitCost: 15 }],
    warehouse: whIdA,
    notes: `طلب شراء ${TAG}`,
    expectedDeliveryDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
  });
  check('create PO → 201', r.status === 201, { s: r.status, d: r.data });
  const poId: string = r.data?.data?._id ?? r.data?.data?.id;
  check('PO number exists', !!r.data?.data?.poNumber, r.data?.data?.poNumber);
  check('PO starts in draft', r.data?.data?.status === 'draft', r.data?.data?.status);
  check('PO totals computed', typeof r.data?.data?.totals?.total === 'number' && r.data.data.totals.total > 0, r.data?.data?.totals);

  r = await admin.patch(`/procurement/purchase-orders/${poId}/issue`);
  check('issue PO → issued', r.status === 200 && r.data?.data?.status === 'issued', r.data?.data?.status);

  r = await admin.patch(`/procurement/purchase-orders/${poId}/issue`);
  check('re-issue PO → 409', r.status === 409, r.status);

  r = await admin.get('/procurement/purchase-orders', { params: { status: 'issued' } });
  const issuedPOs = r.data?.data ?? [];
  check('list issued POs contains ours', issuedPOs.some((p: any) => (p._id ?? p.id) === poId), issuedPOs.length);

  /* ================================================================== */
  /* SECTION 9 — Goods Receipt lifecycle                                */
  /* ================================================================== */
  console.log('▶ SECTION 9 — goods receipt lifecycle');
  /* Record stock before GRN */
  r = await admin.get('/inventory/stock', { params: { item: itemId, warehouse: whIdA } });
  const stockBeforeGRN = (r.data?.data ?? []).find((b: any) => b.item?._id === itemId)?.totalAvailable ?? 0;

  r = await admin.post('/procurement/goods-receipts', {
    poId,
    lines: [{
      poLineId: '0',
      batchNumber: `GRN-${STAMP}`,
      quantityReceived: 80,
      quantityAccepted: 75,
      quantityRejected: 5,
      unitCost: 15,
      notes: '5 تالف',
      inspectionStatus: 'accepted',
    }],
    notes: `استلام جزئي ${TAG}`,
  });
  check('create GRN → 201', r.status === 201, { s: r.status, d: r.data });
  const grnId: string = r.data?.data?._id ?? r.data?.data?.id;
  check('GRN in draft', r.data?.data?.status === 'draft', r.data?.data?.status);

  r = await admin.patch(`/procurement/goods-receipts/${grnId}/post`);
  check('post GRN → posted', r.status === 200 && r.data?.data?.status === 'posted', r.data?.data?.status);

  /* stock increased by accepted quantity (75) */
  r = await admin.get('/inventory/stock', { params: { item: itemId, warehouse: whIdA } });
  const stockAfterGRN = (r.data?.data ?? []).find((b: any) => b.item?._id === itemId)?.totalAvailable ?? 0;
  check('stock increased by 75 accepted', stockAfterGRN === stockBeforeGRN + 75, { before: stockBeforeGRN, after: stockAfterGRN });

  /* FinancialTransaction created */
  const grnFT = await FinancialTransaction.findOne({ goodsReceipt: grnId });
  check('FinancialTransaction created for GRN', !!grnFT, grnFT?.toJSON());
  check('FT amount matches accepted value (75*15=1125)', grnFT?.amount === 1125, grnFT?.amount);

  /* PO status updated (100 ordered, 80 received → partially_received) */
  r = await admin.get(`/procurement/purchase-orders/${poId}`);
  check('PO status is partially_received', r.data?.data?.status === 'partially_received', r.data?.data?.status);

  /* receive the remaining 20 */
  r = await admin.post('/procurement/goods-receipts', {
    poId,
    lines: [{
      poLineId: '0',
      batchNumber: `GRN2-${STAMP}`,
      quantityReceived: 20,
      quantityAccepted: 20,
      quantityRejected: 0,
      unitCost: 15,
    }],
  });
  check('second GRN → 201', r.status === 201, r.status);
  const grn2Id: string = r.data?.data?._id ?? r.data?.data?.id;
  await admin.patch(`/procurement/goods-receipts/${grn2Id}/post`);

  /* PO now fully received → closed */
  r = await admin.get(`/procurement/purchase-orders/${poId}`);
  check('PO auto-closed after full receipt', r.data?.data?.status === 'closed', r.data?.data?.status);

  /* GRN cancel test */
  r = await admin.post('/procurement/goods-receipts', {
    poId,
    lines: [{
      poLineId: '0',
      quantityReceived: 5,
      quantityAccepted: 5,
      quantityRejected: 0,
      unitCost: 15,
    }],
  });
  const grnCancelId: string = r.data?.data?._id ?? r.data?.data?.id;
  r = await admin.patch(`/procurement/goods-receipts/${grnCancelId}/cancel`, { reason: 'خطأ في الطلب' });
  check('cancel GRN → cancelled', r.status === 200 && r.data?.data?.status === 'cancelled', r.data?.data?.status);

  /* ================================================================== */
  /* SECTION 10 — Stock Movement Ledger                                 */
  /* ================================================================== */
  console.log('▶ SECTION 10 — stock movement ledger');
  r = await admin.get('/inventory/movements');
  check('list movements → 200', r.status === 200 && Array.isArray(r.data?.data), r.status);
  check('movements have data', r.data?.data?.length > 0, r.data?.data?.length);

  r = await admin.get('/inventory/movements', { params: { type: 'RECEIPT' } });
  check('filter by type RECEIPT', r.status === 200, r.status);
  const receipts = r.data?.data ?? [];
  check('RECEIPT type filter works', receipts.every((m: any) => m.type === 'RECEIPT'), receipts[0]?.type);

  r = await admin.get('/inventory/movements', { params: { item: itemId } });
  check('filter by item', r.status === 200, r.status);
  const itemMovements = r.data?.data ?? [];
  check('all movements belong to item', itemMovements.every((m: any) => m.item?._id === itemId || m.item === itemId), r.status);

  /* per-item ledger */
  r = await admin.get(`/inventory/item/${itemId}/ledger`, { params: { warehouse: whIdA } });
  check('item ledger → 200', r.status === 200, r.status);
  check('ledger entries exist', (r.data?.data ?? []).length > 0, r.data?.data?.length);

  /* ================================================================== */
  /* SECTION 11 — Low Stock & Expiring                                  */
  /* ================================================================== */
  console.log('▶ SECTION 11 — low stock & expiring');
  /* Seed a small qty for the low-stock item */
  await admin.post('/inventory/receive', {
    item: lowItemId,
    warehouse: whIdA,
    quantity: 5,
    unitCost: 10,
  });

  r = await admin.get('/inventory/low-stock');
  check('low-stock endpoint → 200', r.status === 200, r.status);
  const lowStockItems = r.data?.data ?? [];
  check('low stock item appears', lowStockItems.some((l: any) => l.item?._id === lowItemId), lowStockItems.length);

  /* expiring batches (no expiring items expected, but endpoint works) */
  r = await admin.get('/inventory/expiring', { params: { days: 365 } });
  check('expiring endpoint → 200', r.status === 200, r.status);

  /* expired batches */
  r = await admin.get('/inventory/expired');
  check('expired endpoint → 200', r.status === 200, r.status);

  /* ================================================================== */
  /* SECTION 12 — Stock Balance & Ledger                                */
  /* ================================================================== */
  console.log('▶ SECTION 12 — stock balance & ledger');
  r = await admin.get('/inventory/stock', { params: { item: itemId } });
  check('stock by item → 200', r.status === 200, r.status);
  check('balance row for our item', (r.data?.data ?? []).length > 0, r.data?.data?.length);

  r = await admin.get('/inventory/stock', { params: { warehouse: whIdA } });
  check('stock by warehouse → 200', r.status === 200, r.status);

  r = await admin.get(`/inventory/warehouse/${whIdA}/stock`);
  check('warehouse/:id/stock → 200', r.status === 200, r.status);

  r = await admin.get(`/inventory/item/${itemId}/stock`);
  check('item/:id/stock → 200', r.status === 200, r.status);

  /* batch expiry report */
  r = await admin.get('/inventory/batches/expiring', { params: { days: 365 } });
  check('batches/expiring → 200', r.status === 200, r.status);

  /* ================================================================== */
  /* SECTION 13 — Error paths                                           */
  /* ================================================================== */
  console.log('▶ SECTION 13 — error paths');
  r = await admin.post('/inventory/receive', {
    item: '000000000000000000000000',
    warehouse: whIdA,
    quantity: 10,
    unitCost: 5,
  });
  check('receive with non-existent item → 404', r.status === 404, r.status);

  r = await admin.post('/inventory/receive', {
    item: itemId,
    warehouse: '000000000000000000000000',
    quantity: 10,
    unitCost: 5,
  });
  check('receive with non-existent warehouse → 404', r.status === 404, r.status);

  /* inactive item */
  await InventoryItem.findByIdAndUpdate(itemId, { isActive: false });
  r = await admin.post('/inventory/receive', { item: itemId, warehouse: whIdA, quantity: 10, unitCost: 5 });
  check('receive inactive item → 400', r.status === 400, r.status);
  await InventoryItem.findByIdAndUpdate(itemId, { isActive: true });

  /* invalid supplier for PO */
  r = await admin.post('/procurement/purchase-orders', {
    supplierId: '000000000000000000000000',
    lines: [{ item: itemId, quantity: 10, unitCost: 5 }],
    warehouse: whIdA,
  });
  check('PO with invalid supplier → 404', r.status === 404, r.status);

  /* PR with empty lines → 400 */
  r = await admin.post('/procurement/purchase-requests', { lines: [], warehouse: whIdA });
  check('PR with empty lines → 400', r.status === 400, r.status);

  /* PO with empty lines → 400 */
  r = await admin.post('/procurement/purchase-orders', { supplierId, lines: [], warehouse: whIdA });
  check('PO with empty lines → 400', r.status === 400, r.status);

  /* GRN with non-existent PO → 404 */
  r = await admin.post('/procurement/goods-receipts', {
    poId: '000000000000000000000000',
    lines: [{ poLineId: '0', quantityReceived: 10, quantityAccepted: 10, quantityRejected: 0, unitCost: 5 }],
  });
  check('GRN for non-existent PO → 404', r.status === 404, r.status);

  /* get non-existent supplier */
  r = await admin.get('/procurement/suppliers/000000000000000000000000');
  check('get non-existent supplier → 404', r.status === 404, r.status);

  /* get non-existent PO */
  r = await admin.get('/procurement/purchase-orders/000000000000000000000000');
  check('get non-existent PO → 404', r.status === 404, r.status);

  /* get non-existent GRN */
  r = await admin.get('/procurement/goods-receipts/000000000000000000000000');
  check('get non-existent GRN → 404', r.status === 404, r.status);

  /* get non-existent PR */
  r = await admin.get('/procurement/purchase-requests/000000000000000000000000');
  check('get non-existent PR → 404', r.status === 404, r.status);

  /* ================================================================== */
  /* SECTION 14 — Multi-page pagination                                 */
  /* ================================================================== */
  console.log('▶ SECTION 14 — pagination');
  r = await admin.get('/inventory/movements', { params: { page: 1, limit: 2 } });
  check('pagination page 1 limit 2', r.status === 200 && (r.data?.data ?? []).length <= 2, r.data?.data?.length);

  r = await admin.get('/procurement/suppliers', { params: { page: 1, limit: 1 } });
  check('supplier pagination', r.status === 200, r.status);
  check('supplier pagination has meta', !!r.data?.pagination, r.data?.pagination);

  /* ================================================================== */
  /* SECTION 15 — Cancel GRN on draft                                   */
  /* ================================================================== */
  console.log('▶ SECTION 15 — additional lifecycle edge cases');
  /* PO cancel (draft → cancelled) */
  r = await admin.post('/procurement/purchase-orders', {
    supplierId,
    lines: [{ item: itemId, quantity: 10, unitCost: 5 }],
    warehouse: whIdA,
  });
  const poCancelId: string = r.data?.data?._id ?? r.data?.data?.id;
  r = await admin.patch(`/procurement/purchase-orders/${poCancelId}/cancel`, { reason: 'تم إلغاؤه' });
  check('cancel draft PO → cancelled', r.status === 200 && r.data?.data?.status === 'cancelled', r.data?.data?.status);

  /* Cannot cancel PO from invalid status */
  r = await admin.patch(`/procurement/purchase-orders/${poCancelId}/cancel`, { reason: 'retry' });
  check('re-cancel PO → 409', r.status === 409, r.status);

  /* ── cleanup ── */
  console.log('\n▶ CLEANUP');
  try {
    await User.deleteMany({ email: { $regex: new RegExp(TAG.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) } });
    await InventoryItem.deleteMany({ code: { $in: [ITEM_CODE, LOW_STOCK_ITEM_CODE] } });
    await Warehouse.deleteMany({ code: { $in: [WH_CODE_A, WH_CODE_B] } });
    await StockBatch.deleteMany({ item: { $in: [itemId, lowItemId] } });
    await StockMovement.deleteMany({ item: { $in: [itemId, lowItemId] } });
    await Supplier.deleteMany({ name: { $regex: TAG } });
    await PurchaseRequest.deleteMany({ notes: { $regex: TAG } });
    const poIds = (await PurchaseOrder.find({ notes: { $regex: TAG } }).select('_id').lean()).map((p) => String(p._id));
    const grnIds = (await GoodsReceipt.find({ purchaseOrder: { $in: poIds } }).select('_id').lean()).map((g) => String(g._id));
    await FinancialTransaction.deleteMany({ goodsReceipt: { $in: grnIds } });
    await GoodsReceipt.deleteMany({ _id: { $in: grnIds } });
    await PurchaseOrder.deleteMany({ _id: { $in: poIds } });
    await StockTransfer.deleteMany({ reason: { $regex: TAG } });
    console.log('   cleanup complete');
  } catch (err) {
    console.error('   cleanup error:', err);
  }

  /* ── Summary ── */
  console.log('\n════════════════════════════════════════');
  console.log('  Inventory E2E Results');
  console.log('════════════════════════════════════════');
  console.log(`  Passed: ${pass}`);
  console.log(`  Failed: ${fail}`);
  console.log(`  Total:  ${pass + fail}`);
  console.log('════════════════════════════════════════\n');
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[e2e-inventory] FATAL:', err);
  process.exit(1);
});
