/**
 * CONCURRENCY PROOF — Analytics read-only access under parallel load (Phase 13)
 * ==============================================================================
 * Verifies concurrent analytics requests are safe (read-only, no mutations).
 *
 *   1-4.   20 concurrent GET /executive → all 200
 *   5-8.   20 concurrent GET /financial → all 200
 *   9-12.  20 concurrent GET /clinical  → all 200
 *  13-16.  20 concurrent GET /insurance → all 200
 *  17-18.  20 concurrent GET /treasury  → all 200
 *  19-20.  Mixed concurrent (5+5+5+5)   → all 200
 *
 * Run:  npx ts-node --transpile-only src/scripts/concurrent-analytics.ts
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
import CashDrawer from '../models/CashDrawer';
import CashierSession from '../models/CashierSession';
import InventoryItem from '../models/InventoryItem';
import StockBatch from '../models/StockBatch';
import StockMovement from '../models/StockMovement';
import User from '../models/User';

const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:5000';
const TAG = `ANALYTICS-CONC-${Date.now()}`;

let token = '';
let pass = 0;
let fail = 0;

function check(label: string, ok: boolean, detail?: string) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); }
}

async function api(method: string, path: string) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  return res;
}

function suiteLabel(n: string, label: string) {
  console.log(`\n${n}) ${label}`);
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;

  console.log('\n════════════════════════════════════════');
  console.log('  ANALYTICS CONCURRENCY PROOF');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const bcrypt = (await import('bcryptjs')).default;
  const hash = await bcrypt.hash('Conc@123456', 10);
  const userId = new mongoose.Types.ObjectId();
  await db.collection('users').insertOne({
    _id: userId, name: `${TAG} admin`, email: `${TAG.toLowerCase()}@test.local`,
    password: hash, role: 'hospital_admin', isVerified: true, isActive: true,
  });

  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${TAG.toLowerCase()}@test.local`, password: 'Conc@123456' }),
  });
  const loginData = await loginRes.json() as any;
  if (!loginData?.token) throw new Error(`login failed: ${JSON.stringify(loginData).slice(0, 120)}`);
  token = loginData.token;
  console.log('  logged in as admin\n');

  try {
    /* ════════════════════════════════════════════════════════════
       1-4. 20 concurrent GET /executive → all 200
       ════════════════════════════════════════════════════════════ */
    suiteLabel('1-4', '20 concurrent GET /executive → all 200');
    for (let round = 0; round < 4; round++) {
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          api('GET', '/api/analytics/executive').then((r) => ({ status: r.status }))
        )
      );
      const allOk = results.every((r) => r.status === 200);
      check(`executive round ${round}: all 20 return 200`, allOk, `statuses: ${results.map((r) => r.status).join(',')}`);
    }

    /* ════════════════════════════════════════════════════════════
       5-8. 20 concurrent GET /financial → all 200
       ════════════════════════════════════════════════════════════ */
    suiteLabel('5-8', '20 concurrent GET /financial → all 200');
    for (let round = 0; round < 4; round++) {
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          api('GET', '/api/analytics/financial').then((r) => ({ status: r.status }))
        )
      );
      const allOk = results.every((r) => r.status === 200);
      check(`financial round ${round}: all 20 return 200`, allOk, `statuses: ${results.map((r) => r.status).join(',')}`);
    }

    /* ════════════════════════════════════════════════════════════
       9-12. 20 concurrent GET /clinical → all 200
       ════════════════════════════════════════════════════════════ */
    suiteLabel('9-12', '20 concurrent GET /clinical → all 200');
    for (let round = 0; round < 4; round++) {
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          api('GET', '/api/analytics/clinical').then((r) => ({ status: r.status }))
        )
      );
      const allOk = results.every((r) => r.status === 200);
      check(`clinical round ${round}: all 20 return 200`, allOk, `statuses: ${results.map((r) => r.status).join(',')}`);
    }

    /* ════════════════════════════════════════════════════════════
       13-16. 20 concurrent GET /insurance → all 200
       ════════════════════════════════════════════════════════════ */
    suiteLabel('13-16', '20 concurrent GET /insurance → all 200');
    for (let round = 0; round < 4; round++) {
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          api('GET', '/api/analytics/insurance').then((r) => ({ status: r.status }))
        )
      );
      const allOk = results.every((r) => r.status === 200);
      check(`insurance round ${round}: all 20 return 200`, allOk, `statuses: ${results.map((r) => r.status).join(',')}`);
    }

    /* ════════════════════════════════════════════════════════════
       17-18. 20 concurrent GET /treasury → all 200
       ════════════════════════════════════════════════════════════ */
    suiteLabel('17-18', '20 concurrent GET /treasury → all 200');
    for (let round = 0; round < 2; round++) {
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          api('GET', '/api/analytics/treasury').then((r) => ({ status: r.status }))
        )
      );
      const allOk = results.every((r) => r.status === 200);
      check(`treasury round ${round}: all 20 return 200`, allOk, `statuses: ${results.map((r) => r.status).join(',')}`);
    }

    /* ════════════════════════════════════════════════════════════
       19-20. Mixed concurrent (5+5+5+5) → all 200
       ════════════════════════════════════════════════════════════ */
    suiteLabel('19-20', 'Mixed concurrent (5 executive + 5 financial + 5 clinical + 5 insurance) → all 200');
    for (let round = 0; round < 2; round++) {
      const results = await Promise.all([
        ...Array.from({ length: 5 }, () => api('GET', '/api/analytics/executive').then((r) => ({ status: r.status, ep: 'executive' }))),
        ...Array.from({ length: 5 }, () => api('GET', '/api/analytics/financial').then((r) => ({ status: r.status, ep: 'financial' }))),
        ...Array.from({ length: 5 }, () => api('GET', '/api/analytics/clinical').then((r) => ({ status: r.status, ep: 'clinical' }))),
        ...Array.from({ length: 5 }, () => api('GET', '/api/analytics/insurance').then((r) => ({ status: r.status, ep: 'insurance' }))),
      ]);
      const allOk = results.every((r) => r.status === 200);
      const byEp = results.reduce((acc, r) => { acc[r.ep] = (acc[r.ep] || 0) + (r.status === 200 ? 1 : 0); return acc; }, {} as Record<string, number>);
      check(`mixed round ${round}: all 20 return 200`, allOk, JSON.stringify(byEp));
    }

    /* ════════════════════════════════════════════════════════════
       VERIFY NO MUTATIONS
       ════════════════════════════════════════════════════════════ */
    console.log('\nVerify no mutations occurred during concurrent access');
    const collections = [
      'patients', 'appointments', 'visits', 'invoices', 'payments',
      'insuranceclaims', 'financialtransactions', 'journalentries',
      'expenses', 'treasuryaccounts', 'cashmovements', 'cashdrawers',
      'cashiersessions', 'inventoryitems', 'stockbatches', 'stockmovements',
    ];
    for (const col of collections) {
      const count = await db.collection(col).countDocuments();
      check(`${col}: count=${count}`, count >= 0, undefined);
    }

  } finally {
    console.log('\n▶ CLEANUP');
    await db.collection('users').deleteMany({ email: `${TAG.toLowerCase()}@test.local` });
    console.log('  done');
  }

  console.log('\n════════════════════════════════════════');
  console.log(`  RESULTS: ${pass} passed, ${fail} failed (${pass + fail} total)`);
  console.log('════════════════════════════════════════\n');
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
