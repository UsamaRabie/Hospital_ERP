/**
 * PERF PROOF — Inventory domain (Phase 8)
 * =========================================
 * Tagged fixtures (__invPerf): validates stock receipt, deduction, balance
 * query, ledger query, concurrent operations, supplier CRUD, and PO creation
 * latency over the LIVE API.
 *
 * All test data is tagged and cleaned up in the finally block.
 */
import axios from 'axios';
import mongoose from 'mongoose';

const API = 'http://localhost:5000/api';
const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = '__invPerf';

let pass = 0;
let fail = 0;

function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.log(`   FAIL ${name}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 160)}` : ''}`);
  }
}

function pad(s: string, w: number): string {
  return s.length >= w ? s : s + ' '.repeat(w - s.length);
}

function fmtMs(ms: number): string {
  return `${ms}ms`;
}

interface BenchResult {
  label: string;
  avg: number;
  max: number;
  total?: number;
  ok: boolean;
}

function fmtResult(r: BenchResult): string {
  const check = r.ok ? '  ✓' : '  ✗';
  if (r.total !== undefined) {
    return `  ${pad(r.label, 24)}total: ${fmtMs(r.total).padStart(6)}           ${check}`;
  }
  return `  ${pad(r.label, 24)}avg: ${fmtMs(r.avg).padStart(6)}  max: ${fmtMs(r.max).padStart(6)}  ${check}`;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const t0 = Date.now();
  let adminAuth = { Authorization: '' };

  const results: BenchResult[] = [];
  const seededItemIds: mongoose.Types.ObjectId[] = [];
  const seededWarehouseIds: mongoose.Types.ObjectId[] = [];
  const seededSupplierIds: mongoose.Types.ObjectId[] = [];
  const seededPOIds: mongoose.Types.ObjectId[] = [];

  try {
    /* ---------- cleanup previous runs ---------- */
    console.log('>> cleaning previous run data...');
    for (const c of ['stockmovements', 'stockbatches', 'purchaseorders', 'suppliers', 'inventoryitems', 'warehouses', 'users']) {
      await db.collection(c).deleteMany({ tag: TAG });
    }

    /* ---------- admin identity ---------- */
    const bcrypt = (await import('bcryptjs')).default;
    const hash = await bcrypt.hash('123456', 10);
    const adminId = new mongoose.Types.ObjectId();
    await db.collection('users').insertOne({
      _id: adminId, tag: TAG, name: `${TAG} admin`,
      email: `${TAG.toLowerCase()}@test.local`, password: hash,
      role: 'hospital_admin', isVerified: true, isActive: true,
    });
    const login = await axios.post(`${API}/auth/login`, {
      email: `${TAG.toLowerCase()}@test.local`, password: '123456',
    }, { validateStatus: () => true });
    if (!login.data?.token) throw new Error(`admin login failed: ${JSON.stringify(login.data).slice(0, 120)}`);
    adminAuth = { Authorization: `Bearer ${login.data.token}` };

    /* ---------- seed warehouses ---------- */
    console.log('>> seeding warehouses...');
    for (let i = 0; i < 2; i++) {
      const whId = new mongoose.Types.ObjectId();
      await db.collection('warehouses').insertOne({
        _id: whId, tag: TAG, code: `PERF-WH-${i}`, name: `Perf Warehouse ${i}`,
        type: i === 0 ? 'pharmacy' : 'storage', isActive: true,
        createdAt: new Date(), updatedAt: new Date(),
      });
      seededWarehouseIds.push(whId);
    }
    const [wh1, wh2] = seededWarehouseIds;

    /* ---------- seed items ---------- */
    console.log('>> seeding inventory items...');
    for (let i = 0; i < 5; i++) {
      const itemId = new mongoose.Types.ObjectId();
      await db.collection('inventoryitems').insertOne({
        _id: itemId, tag: TAG, code: `PERF-ITEM-${i}`, name: `Perf Item ${i}`,
        category: 'medication', unit: 'unit', isActive: true, isStockTracked: true,
        requiresBatch: false, reorderLevel: 10, reorderQuantity: 100,
        createdBy: adminId, createdAt: new Date(), updatedAt: new Date(),
      });
      seededItemIds.push(itemId);
    }

    console.log(`>> seed complete in ${Math.round((Date.now() - t0) / 1000)}s\n`);

    /* ═══════════════════════════════════════════════════════════════
       TEST 1: Stock Receipt (target < 500ms avg, < 1000ms max)
       ═══════════════════════════════════════════════════════════════ */
    console.log('>> 1) Stock Receipt');
    {
      const item = String(seededItemIds[0]);
      const warehouse = String(wh1);
      const times: number[] = [];
      for (let i = 0; i < 10; i++) {
        const t0 = Date.now();
        const res = await axios.post(`${API}/inventory/receive`, {
          item, warehouse, quantity: 100, unitCost: 5.0,
        }, { headers: adminAuth, validateStatus: () => true });
        times.push(Date.now() - t0);
        if (res.status >= 400) {
          console.log(`      receipt ${i} failed: ${res.status} ${JSON.stringify(res.data).slice(0, 100)}`);
        }
      }
      const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
      const max = Math.max(...times);
      results.push({ label: 'Stock Receipt', avg, max, ok: avg < 500 && max < 1000 });
    }

    /* ═══════════════════════════════════════════════════════════════
       TEST 2: Stock Deduction (target < 300ms avg, < 500ms max)
       ═══════════════════════════════════════════════════════════════ */
    console.log('>> 2) Stock Deduction');
    {
      const item = String(seededItemIds[1]);
      const warehouse = String(wh1);
      /* seed 1000 units */
      await axios.post(`${API}/inventory/receive`, {
        item, warehouse, quantity: 1000, unitCost: 3.0,
      }, { headers: adminAuth, validateStatus: () => true });

      const times: number[] = [];
      for (let i = 0; i < 10; i++) {
        const t0 = Date.now();
        const res = await axios.post(`${API}/inventory/deduct`, {
          item, warehouse, quantity: 10, reason: `perf-deduct-${i}`,
        }, { headers: adminAuth, validateStatus: () => true });
        times.push(Date.now() - t0);
        if (res.status >= 400) {
          console.log(`      deduction ${i} failed: ${res.status} ${JSON.stringify(res.data).slice(0, 100)}`);
        }
      }
      const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
      const max = Math.max(...times);
      results.push({ label: 'Stock Deduction', avg, max, ok: avg < 300 && max < 500 });
    }

    /* ═══════════════════════════════════════════════════════════════
       TEST 3: Stock Balance Query (target < 200ms avg, < 400ms max)
       ═══════════════════════════════════════════════════════════════ */
    console.log('>> 3) Stock Balance Query');
    {
      const warehouse = String(wh1);
      const times: number[] = [];
      for (let i = 0; i < 10; i++) {
        const t0 = Date.now();
        await axios.get(`${API}/inventory/stock`, {
          headers: adminAuth, validateStatus: () => true,
        });
        times.push(Date.now() - t0);
      }
      const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
      const max = Math.max(...times);
      results.push({ label: 'Stock Balance Query', avg, max, ok: avg < 200 && max < 400 });
    }

    /* ═══════════════════════════════════════════════════════════════
       TEST 4: Stock Ledger Query (target < 300ms avg, < 500ms max)
       ═══════════════════════════════════════════════════════════════ */
    console.log('>> 4) Stock Ledger Query');
    {
      const item = String(seededItemIds[0]);
      /* generate 20 movements */
      const warehouse = String(wh1);
      for (let i = 0; i < 10; i++) {
        await axios.post(`${API}/inventory/receive`, {
          item, warehouse, quantity: 1, unitCost: 1.0,
        }, { headers: adminAuth, validateStatus: () => true });
      }
      for (let i = 0; i < 10; i++) {
        await axios.post(`${API}/inventory/deduct`, {
          item, warehouse, quantity: 1, reason: 'ledger-seed',
        }, { headers: adminAuth, validateStatus: () => true });
      }

      const times: number[] = [];
      for (let i = 0; i < 10; i++) {
        const t0 = Date.now();
        await axios.get(`${API}/inventory/movements?page=1&limit=20`, {
          headers: adminAuth, validateStatus: () => true,
        });
        times.push(Date.now() - t0);
      }
      const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
      const max = Math.max(...times);
      results.push({ label: 'Stock Ledger Query', avg, max, ok: avg < 300 && max < 500 });
    }

    /* ═══════════════════════════════════════════════════════════════
       TEST 5: Concurrent Deductions (target < 1000ms total)
       ═══════════════════════════════════════════════════════════════ */
    console.log('>> 5) Concurrent Deductions');
    {
      const item = String(seededItemIds[2]);
      const warehouse = String(wh1);
      /* receive 500 units */
      await axios.post(`${API}/inventory/receive`, {
        item, warehouse, quantity: 500, unitCost: 2.0,
      }, { headers: adminAuth, validateStatus: () => true });

      /* fire 10 parallel deductions of 10 each = 100 total */
      const t0 = Date.now();
      const promises = Array.from({ length: 10 }, (_, i) =>
        axios.post(`${API}/inventory/deduct`, {
          item, warehouse, quantity: 10, reason: `concurrent-ded-${i}`,
        }, { headers: adminAuth, validateStatus: () => true })
      );
      const responses = await Promise.all(promises);
      const total = Date.now() - t0;

      const allOk = responses.every((r) => r.status < 400);
      results.push({ label: 'Concurrent Deductions', avg: 0, max: 0, total, ok: allOk && total < 1000 });
    }

    /* ═══════════════════════════════════════════════════════════════
       TEST 6: Concurrent Receipts (target < 1000ms total)
       ═══════════════════════════════════════════════════════════════ */
    console.log('>> 6) Concurrent Receipts');
    {
      const item = String(seededItemIds[3]);
      const warehouse = String(wh1);

      const t0 = Date.now();
      const promises = Array.from({ length: 10 }, (_, i) =>
        axios.post(`${API}/inventory/receive`, {
          item, warehouse, quantity: 50, unitCost: 1.5,
        }, { headers: adminAuth, validateStatus: () => true })
      );
      const responses = await Promise.all(promises);
      const total = Date.now() - t0;

      const allOk = responses.every((r) => r.status < 400);
      results.push({ label: 'Concurrent Receipts', avg: 0, max: 0, total, ok: allOk && total < 1000 });
    }

    /* ═══════════════════════════════════════════════════════════════
       TEST 7: Supplier CRUD (target < 200ms avg)
       ═══════════════════════════════════════════════════════════════ */
    console.log('>> 7) Supplier CRUD');
    {
      const times: number[] = [];
      const supplierTimes: number[] = [];

      /* create */
      for (let i = 0; i < 10; i++) {
        const t0 = Date.now();
        const res = await axios.post(`${API}/procurement/suppliers`, {
          name: `${TAG}-supplier-${i}-${Date.now()}`,
          phone: `+966500000${String(i).padStart(3, '0')}`,
          email: `${TAG}-sup-${i}@test.local`,
        }, { headers: adminAuth, validateStatus: () => true });
        times.push(Date.now() - t0);
        if (res.status < 400 && res.data?.data?._id) {
          seededSupplierIds.push(new mongoose.Types.ObjectId(res.data.data._id));
        }
      }

      /* update the ones we created */
      for (const supId of seededSupplierIds) {
        const t0 = Date.now();
        await axios.put(`${API}/procurement/suppliers/${String(supId)}`, {
          address: 'Updated perf address',
        }, { headers: adminAuth, validateStatus: () => true });
        supplierTimes.push(Date.now() - t0);
      }

      const allTimes = [...times, ...supplierTimes];
      const avg = Math.round(allTimes.reduce((a, b) => a + b, 0) / allTimes.length);
      const max = Math.max(...allTimes);
      results.push({ label: 'Supplier CRUD', avg, max, ok: avg < 200 });
    }

    /* ═══════════════════════════════════════════════════════════════
       TEST 8: Purchase Order Creation (target < 500ms)
       ═══════════════════════════════════════════════════════════════ */
    console.log('>> 8) Purchase Order Creation');
    {
      if (seededSupplierIds.length === 0) throw new Error('no suppliers seeded for PO test');

      const times: number[] = [];
      for (let i = 0; i < 10; i++) {
        const t0 = Date.now();
        const res = await axios.post(`${API}/procurement/purchase-orders`, {
          supplierId: String(seededSupplierIds[i % seededSupplierIds.length]),
          warehouse: String(wh1),
          lines: [
            { item: String(seededItemIds[0]), quantity: 10, unitCost: 5.0 },
            { item: String(seededItemIds[1]), quantity: 20, unitCost: 3.0 },
            { item: String(seededItemIds[2]), quantity: 15, unitCost: 4.0 },
          ],
          notes: `${TAG}-po-${i}`,
        }, { headers: adminAuth, validateStatus: () => true });
        times.push(Date.now() - t0);
        if (res.status < 400 && res.data?.data?._id) {
          seededPOIds.push(new mongoose.Types.ObjectId(res.data.data._id));
        }
      }
      const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
      const max = Math.max(...times);
      results.push({ label: 'PO Creation', avg, max, ok: avg < 500 });
    }

    /* ═══════════════════════════════════════════════════════════════
       RESULTS
       ═══════════════════════════════════════════════════════════════ */
    console.log('\n');
    console.log('══════════════════════════════════════');
    console.log('  Inventory Performance Results');
    console.log('══════════════════════════════════════');
    for (const r of results) {
      console.log(fmtResult(r));
    }
    console.log('══════════════════════════════════════');
    if (results.every((r) => r.ok)) {
      console.log('  All performance tests passed ✓');
    } else {
      const failed = results.filter((r) => !r.ok).map((r) => r.label);
      console.log(`  Failed: ${failed.join(', ')}`);
      fail++;
    }
    console.log('══════════════════════════════════════');

  } finally {
    console.log('\n>> cleaning up tagged fixtures...');
    const tClean = Date.now();
    for (const c of ['stockmovements', 'stockbatches', 'purchaseorders', 'suppliers', 'inventoryitems', 'warehouses']) {
      await db.collection(c).deleteMany({ tag: TAG });
    }
    await db.collection('users').deleteMany({ email: `${TAG.toLowerCase()}@test.local` });
    console.log(`>> cleanup done in ${Math.round((Date.now() - tClean) / 1000)}s`);
  }

  await mongoose.disconnect();
  console.log(`\nRESULT: ${pass} passed, ${fail} failed (total ${Math.round((Date.now() - t0) / 1000)}s)\n`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('FATAL:', err instanceof Error ? err.message : err);
  try {
    const c = mongoose.connection.db;
    if (c) {
      for (const col of ['stockmovements', 'stockbatches', 'purchaseorders', 'suppliers', 'inventoryitems', 'warehouses']) {
        await c.collection(col).deleteMany({ tag: TAG });
      }
      await c.collection('users').deleteMany({ email: `${TAG.toLowerCase()}@test.local` });
    }
    await mongoose.disconnect();
  } catch { /* ignore */ }
  process.exit(1);
});
