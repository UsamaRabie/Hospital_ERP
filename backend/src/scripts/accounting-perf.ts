/**
 * PERFORMANCE PROOF — Accounting domain at scale (Phase 11)
 * ==========================================================
 * Seeds 50 accounts (10 per type) and 5,000 journal entries with 2-4 lines
 * each, then runs 10 benchmarks against the live API to prove all hot paths
 * stay within acceptable latency thresholds.
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 * Run:  npx ts-node --transpile-only src/scripts/accounting-perf.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import axios from 'axios';
import mongoose from 'mongoose';

const API = process.env.E2E_API_URL || 'http://localhost:5000/api';
const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `ACCT-PERF-${Date.now()}`;
const N_ACCOUNTS = 50;
const N_JOURNALS = 5000;
const N_LINES_MIN = 2;
const N_LINES_MAX = 4;

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   ✅ ${name}`);
  } else {
    fail++;
    console.log(`   ❌ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 200)}` : ''}`);
  }
}

async function timedMs(label: string, fn: () => Promise<any>, iterations = 5): Promise<number> {
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    await fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.min(times.length - 1, Math.floor(iterations * 0.95))];
  const median = times[Math.floor(iterations / 2)];
  console.log(`      ${label}: median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms`);
  return p95;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  console.log('\n════════════════════════════════════════');
  console.log('  ACCOUNTING PERFORMANCE PROOF');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  let authToken = '';

  try {
    /* ── Login ────────────────────────────────────────────────── */
    const bcrypt = (await import('bcryptjs')).default;
    const hash = await bcrypt.hash('Perf@123456', 10);
    const perfUserId = new mongoose.Types.ObjectId();
    await db.collection('users').insertOne({
      _id: perfUserId,
      name: `${TAG} admin`,
      email: `${TAG.toLowerCase()}@test.local`,
      password: hash,
      role: 'hospital_admin',
      isVerified: true,
      isActive: true,
    });
    const loginRes = await axios.post(`${API}/auth/login`, {
      email: `${TAG.toLowerCase()}@test.local`,
      password: 'Perf@123456',
    }, { validateStatus: () => true });
    if (!loginRes.data?.token) throw new Error(`login failed: ${JSON.stringify(loginRes.data).slice(0, 120)}`);
    authToken = loginRes.data.token;
    console.log('   logged in as admin');

    const authHeaders = { Authorization: `Bearer ${authToken}` };

    /* ── Cleanup previous runs ────────────────────────────────── */
    console.log('>> cleaning previous perf data...');
    await db.collection('journalentries').deleteMany({ tag: TAG });
    await db.collection('accounts').deleteMany({ tag: TAG });

    /* ── Create 50 accounts (10 per type) ─────────────────────── */
    console.log(`>> seeding ${N_ACCOUNTS} accounts...`);
    const accountTypes = ['asset', 'liability', 'equity', 'revenue', 'expense'] as const;
    const normalBalanceMap: Record<string, 'debit' | 'credit'> = {
      asset: 'debit', liability: 'credit', equity: 'credit', revenue: 'credit', expense: 'debit',
    };
    const accountIds: string[] = [];
    let codeCounter = 7000;

    for (const type of accountTypes) {
      for (let i = 0; i < 10; i++) {
        const code = String(codeCounter++);
        const res = await axios.post(`${API}/accounting`, {
          code,
          name: `${TAG} ${type} ${i}`,
          nameAr: `${TAG} ${type} ${i}`,
          type,
          normalBalance: normalBalanceMap[type],
          description: TAG,
        }, { headers: authHeaders, validateStatus: () => true });
        if (res.data?.data?._id) accountIds.push(res.data.data._id);
      }
    }
    console.log(`   created ${accountIds.length} accounts`);

    if (accountIds.length < 2) {
      throw new Error('Need at least 2 accounts for journal seeding');
    }

    /* ── Create 5000 journal entries via direct DB insert ──────── */
    console.log(`>> seeding ${N_JOURNALS} journal entries...`);
    const BATCH = 500;
    const now = new Date();
    const currentYear = now.getFullYear();

    for (let batch = 0; batch < N_JOURNALS; batch += BATCH) {
      const docs: any[] = [];
      for (let i = batch; i < Math.min(batch + BATCH, N_JOURNALS); i++) {
        const nLines = N_LINES_MIN + (i % (N_LINES_MAX - N_LINES_MIN + 1));
        const lines: any[] = [];
        let totalDr = 0;
        let totalCr = 0;

        for (let l = 0; l < nLines; l++) {
          const acctIdx = (i + l) % accountIds.length;
          const amount = Math.round((10 + Math.random() * 990) * 100) / 100;
          if (l % 2 === 0) {
            lines.push({ account: new mongoose.Types.ObjectId(accountIds[acctIdx]), debit: amount, credit: 0 });
            totalDr += amount;
          } else {
            lines.push({ account: new mongoose.Types.ObjectId(accountIds[acctIdx]), debit: 0, credit: amount });
            totalCr += amount;
          }
        }

        /* Adjust last line to balance */
        const diff = Math.round((totalDr - totalCr) * 100) / 100;
        if (diff > 0) {
          lines[lines.length - 1].credit += diff;
          lines[lines.length - 1].debit = 0;
          totalCr += diff;
        } else if (diff < 0) {
          lines[lines.length - 1].debit += Math.abs(diff);
          lines[lines.length - 1].credit = 0;
          totalDr += Math.abs(diff);
        }

        const entryDate = new Date(currentYear, Math.floor(Math.random() * 12), 1 + Math.floor(Math.random() * 28));

        docs.push({
          tag: TAG,
          journalNumber: `JE-PERF-${currentYear}-${String(i).padStart(6, '0')}`,
          entryDate,
          description: `${TAG} perf journal ${i}`,
          status: 'posted',
          postingDate: now,
          postedAt: now,
          postedBy: perfUserId,
          totalDebit: Math.round(totalDr * 100) / 100,
          totalCredit: Math.round(totalCr * 100) / 100,
          lines,
        });
      }
      await db.collection('journalentries').insertMany(docs, { ordered: false });
      if ((batch / BATCH) % 5 === 0) console.log(`   ... ${Math.min(batch + BATCH, N_JOURNALS)}/${N_JOURNALS}`);
    }
    console.log(`   seeded ${N_JOURNALS} journals`);

    /* ════════════════════════════════════════════════════════════ */
    /* BENCHMARKS                                                */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ BENCHMARKS\n');

    /* 1. Account lookup by code (< 100ms) */
    const t1 = await timedMs('account lookup by code', () =>
      axios.get(`${API}/accounting`, { headers: authHeaders, params: { search: '7000' }, validateStatus: () => true })
    );
    check('account lookup by code < 100ms', t1 < 100, `${t1.toFixed(1)}ms`);

    /* 2. Account list with type filter (< 200ms) */
    const t2 = await timedMs('account list with type filter', () =>
      axios.get(`${API}/accounting`, { headers: authHeaders, params: { type: 'asset' }, validateStatus: () => true })
    );
    check('account list with type filter < 200ms', t2 < 200, `${t2.toFixed(1)}ms`);

    /* 3. Journal list with status filter (< 400ms) */
    const t3 = await timedMs('journal list with status filter', () =>
      axios.get(`${API}/accounting/journals`, { headers: authHeaders, params: { status: 'posted' }, validateStatus: () => true })
    );
    check('journal list with status filter < 400ms', t3 < 400, `${t3.toFixed(1)}ms`);

    /* 4. Journal detail (< 300ms) */
    const firstJournal = await db.collection('journalentries').findOne({ tag: TAG });
    if (firstJournal) {
      const t4 = await timedMs('journal detail', () =>
        axios.get(`${API}/accounting/journals/${firstJournal._id}`, { headers: authHeaders, validateStatus: () => true })
      );
      check('journal detail < 300ms', t4 < 300, `${t4.toFixed(1)}ms`);
    }

    /* 5. General ledger for single account (< 600ms) */
    if (accountIds[0]) {
      const t5 = await timedMs('general ledger for account', () =>
        axios.get(`${API}/accounting/reports/general-ledger`, {
          headers: authHeaders,
          params: { accountId: accountIds[0] },
          validateStatus: () => true,
        })
      );
      check('general ledger < 600ms', t5 < 600, `${t5.toFixed(1)}ms`);
    }

    /* 6. Trial balance aggregation (< 1000ms) */
    const t6 = await timedMs('trial balance aggregation', () =>
      axios.get(`${API}/accounting/reports/trial-balance`, { headers: authHeaders, validateStatus: () => true })
    );
    check('trial balance < 1000ms', t6 < 1000, `${t6.toFixed(1)}ms`);

    /* 7. P&L aggregation (< 1200ms) */
    const t7 = await timedMs('P&L aggregation', () =>
      axios.get(`${API}/accounting/reports/profit-loss`, { headers: authHeaders, validateStatus: () => true })
    );
    check('P&L aggregation < 1200ms', t7 < 1200, `${t7.toFixed(1)}ms`);

    /* 8. Balance sheet aggregation (< 1200ms) */
    const t8 = await timedMs('balance sheet aggregation', () =>
      axios.get(`${API}/accounting/reports/balance-sheet`, { headers: authHeaders, validateStatus: () => true })
    );
    check('balance sheet < 1200ms', t8 < 1200, `${t8.toFixed(1)}ms`);

    /* 9. AR aggregation (< 1200ms) */
    const t9 = await timedMs('AR aggregation', () =>
      axios.get(`${API}/accounting/reports/accounts-receivable`, { headers: authHeaders, validateStatus: () => true })
    );
    check('AR aggregation < 1200ms', t9 < 1200, `${t9.toFixed(1)}ms`);

    /* 10. Dashboard stats (< 500ms) */
    const t10 = await timedMs('dashboard stats', () =>
      axios.get(`${API}/accounting/reports/dashboard`, { headers: authHeaders, validateStatus: () => true })
    );
    check('dashboard stats < 500ms', t10 < 500, `${t10.toFixed(1)}ms`);

  } finally {
    /* ── Cleanup ───────────────────────────────────────────────── */
    console.log('\n▶ CLEANUP');
    await db.collection('journalentries').deleteMany({ tag: TAG });
    await db.collection('accounts').deleteMany({ tag: TAG });
    await db.collection('users').deleteMany({ email: `${TAG.toLowerCase()}@test.local` });
    console.log('  done');
  }

  /* ── Summary ──────────────────────────────────────────────── */
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULTS: ${pass} passed, ${fail} failed (${pass + fail} total)`);
  console.log('════════════════════════════════════════\n');
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
