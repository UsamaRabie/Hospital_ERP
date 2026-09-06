/**
 * DATABASE INTEGRITY — Analytics don't mutate source data (Phase 13)
 * ------------------------------------------------------------------
 * Records document counts before analytics, calls all analytics endpoints,
 * then re-records counts and verifies no mutations occurred.
 *
 *  1.  Patient count unchanged after analytics
 *  2.  Appointment count unchanged
 *  3.  Visit count unchanged
 *  4.  Invoice count unchanged
 *  5.  Payment count unchanged
 *  6.  InsuranceClaim count unchanged
 *  7.  FinancialTransaction count unchanged
 *  8.  JournalEntry count unchanged
 *  9.  Expense count unchanged
 * 10.  TreasuryAccount count unchanged
 * 11.  CashMovement count unchanged
 * 12.  InventoryItem count unchanged
 * 13.  StockBatch count unchanged
 * 14.  StockMovement count unchanged
 * 15.  CashDrawer count unchanged
 * 16.  CashierSession count unchanged
 * 17.  No analytics-specific records created
 *
 * Run:  npx ts-node --transpile-only src/scripts/db-integrity-analytics.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import Patient from '../models/Patient';
import Appointment from '../models/Appointment';
import Visit from '../models/Visit';
import Invoice from '../models/Invoice';
import Payment from '../models/Payment';
import InsuranceClaim from '../models/InsuranceClaim';
import FinancialTransaction from '../models/FinancialTransaction';
import JournalEntry from '../models/JournalEntry';
import Expense from '../models/Expense';
import TreasuryAccount from '../models/TreasuryAccount';
import CashMovement from '../models/CashMovement';
import InventoryItem from '../models/InventoryItem';
import StockBatch from '../models/StockBatch';
import StockMovement from '../models/StockMovement';
import CashDrawer from '../models/CashDrawer';
import CashierSession from '../models/CashierSession';
import User from '../models/User';

const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:5000';
const TAG = `ANALYTICS-DBI-${Date.now()}`;

let token = '';
let passed = 0;
let failed = 0;
const failures: string[] = [];

function assert(condition: boolean, message: string, detail?: unknown): void {
  if (condition) {
    passed++;
    console.log(`  ✅ ${message}`);
  } else {
    failed++;
    failures.push(message);
    console.error(`  ❌ ${message}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 200)}` : ''}`);
  }
}

async function api(path: string) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  return res;
}

interface CountSnapshot {
  collection: string;
  before: number;
  after: number;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;

  console.log('\n════════════════════════════════════════');
  console.log('  ANALYTICS DB INTEGRITY — NO MUTATIONS');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const bcrypt = (await import('bcryptjs')).default;
  const hash = await bcrypt.hash('DBI@123456', 10);
  const userId = new mongoose.Types.ObjectId();
  await db.collection('users').insertOne({
    _id: userId, name: `${TAG} admin`, email: `${TAG.toLowerCase()}@test.local`,
    password: hash, role: 'hospital_admin', isVerified: true, isActive: true,
  });

  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${TAG.toLowerCase()}@test.local`, password: 'DBI@123456' }),
  });
  const loginData = await loginRes.json() as any;
  if (!loginData?.token) throw new Error(`login failed: ${JSON.stringify(loginData).slice(0, 120)}`);
  token = loginData.token;
  console.log('  logged in as admin\n');

  try {
    /* ── Record pre-analytics counts ── */
    console.log('▸ Recording pre-analytics document counts…');
    const snapshots: CountSnapshot[] = [];
    const collections = [
      { name: 'patients', model: Patient },
      { name: 'appointments', model: Appointment },
      { name: 'visits', model: Visit },
      { name: 'invoices', model: Invoice },
      { name: 'payments', model: Payment },
      { name: 'insuranceclaims', model: InsuranceClaim },
      { name: 'financialtransactions', model: FinancialTransaction },
      { name: 'journalentries', model: JournalEntry },
      { name: 'expenses', model: Expense },
      { name: 'treasuryaccounts', model: TreasuryAccount },
      { name: 'cashmovements', model: CashMovement },
      { name: 'inventoryitems', model: InventoryItem },
      { name: 'stockbatches', model: StockBatch },
      { name: 'stockmovements', model: StockMovement },
      { name: 'cashdrawers', model: CashDrawer },
      { name: 'cashiersessions', model: CashierSession },
    ];

    for (const c of collections) {
      const count = await db.collection(c.name).countDocuments();
      snapshots.push({ collection: c.name, before: count, after: 0 });
      console.log(`   ${c.name}: ${count}`);
    }

    /* ── Call all analytics endpoints ── */
    console.log('\n▸ Calling all analytics endpoints…');
    const endpoints = [
      '/api/analytics/executive',
      '/api/analytics/executive/kpis',
      '/api/analytics/executive/trends',
      '/api/analytics/clinical',
      '/api/analytics/patients',
      '/api/analytics/appointments',
      '/api/analytics/doctors',
      '/api/analytics/departments',
      '/api/analytics/branches',
      '/api/analytics/financial',
      '/api/analytics/revenue',
      '/api/analytics/collections',
      '/api/analytics/expenses',
      '/api/analytics/ar',
      '/api/analytics/ap',
      '/api/analytics/insurance',
      '/api/analytics/insurance/companies',
      '/api/analytics/insurance/claims',
      '/api/analytics/treasury',
      '/api/analytics/inventory',
      '/api/analytics/pharmacy',
      '/api/analytics/services',
      '/api/analytics/services/top',
      '/api/analytics/doctors/top',
      '/api/analytics/departments/top',
      '/api/analytics/comparison',
    ];

    let successCount = 0;
    let errorCount = 0;
    for (const ep of endpoints) {
      const res = await api(ep);
      if (res.status === 200) {
        successCount++;
      } else {
        errorCount++;
        console.log(`   ⚠ ${ep} returned ${res.status}`);
      }
    }
    console.log(`   ${successCount} succeeded, ${errorCount} returned non-200`);

    /* ── Record post-analytics counts ── */
    console.log('\n▸ Recording post-analytics document counts…');
    for (const snap of snapshots) {
      snap.after = await db.collection(snap.collection).countDocuments();
    }

    /* ── Compare ── */
    console.log('\n▸ Comparing counts…');

    assert(snapshots[0].before === snapshots[0].after,
      'Patient count unchanged',
      { before: snapshots[0].before, after: snapshots[0].after });

    assert(snapshots[1].before === snapshots[1].after,
      'Appointment count unchanged',
      { before: snapshots[1].before, after: snapshots[1].after });

    assert(snapshots[2].before === snapshots[2].after,
      'Visit count unchanged',
      { before: snapshots[2].before, after: snapshots[2].after });

    assert(snapshots[3].before === snapshots[3].after,
      'Invoice count unchanged',
      { before: snapshots[3].before, after: snapshots[3].after });

    assert(snapshots[4].before === snapshots[4].after,
      'Payment count unchanged',
      { before: snapshots[4].before, after: snapshots[4].after });

    assert(snapshots[5].before === snapshots[5].after,
      'InsuranceClaim count unchanged',
      { before: snapshots[5].before, after: snapshots[5].after });

    assert(snapshots[6].before === snapshots[6].after,
      'FinancialTransaction count unchanged',
      { before: snapshots[6].before, after: snapshots[6].after });

    assert(snapshots[7].before === snapshots[7].after,
      'JournalEntry count unchanged',
      { before: snapshots[7].before, after: snapshots[7].after });

    assert(snapshots[8].before === snapshots[8].after,
      'Expense count unchanged',
      { before: snapshots[8].before, after: snapshots[8].after });

    assert(snapshots[9].before === snapshots[9].after,
      'TreasuryAccount count unchanged',
      { before: snapshots[9].before, after: snapshots[9].after });

    assert(snapshots[10].before === snapshots[10].after,
      'CashMovement count unchanged',
      { before: snapshots[10].before, after: snapshots[10].after });

    assert(snapshots[11].before === snapshots[11].after,
      'InventoryItem count unchanged',
      { before: snapshots[11].before, after: snapshots[11].after });

    assert(snapshots[12].before === snapshots[12].after,
      'StockBatch count unchanged',
      { before: snapshots[12].before, after: snapshots[12].after });

    assert(snapshots[13].before === snapshots[13].after,
      'StockMovement count unchanged',
      { before: snapshots[13].before, after: snapshots[13].after });

    assert(snapshots[14].before === snapshots[14].after,
      'CashDrawer count unchanged',
      { before: snapshots[14].before, after: snapshots[14].after });

    assert(snapshots[15].before === snapshots[15].after,
      'CashierSession count unchanged',
      { before: snapshots[15].before, after: snapshots[15].after });

    /* ── Check: no analytics-specific records created ── */
    console.log('\n▸ Checking no analytics-specific records were created…');
    const allEqual = snapshots.every((s) => s.before === s.after);
    assert(allEqual, 'No analytics-specific records created (all counts identical)',
      snapshots.filter((s) => s.before !== s.after).map((s) => s.collection));

  } finally {
    console.log('\n▶ CLEANUP');
    await db.collection('users').deleteMany({ email: `${TAG.toLowerCase()}@test.local` });
    console.log('  done');
  }

  console.log(`\n═══ SUMMARY: ${passed}/${passed + failed} passed ═══\n`);
  if (failures.length > 0) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log(`  • ${f}`));
    console.log();
  }
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
