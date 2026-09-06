/**
 * CONCURRENCY PROOF — Accounting domain under parallel load (Phase 11)
 * ====================================================================
 * Proves the atomic guarded-update designs hold under races:
 *
 *   1-4.   Concurrent account creation with same code → exactly 1 succeeds
 *   5-8.   Concurrent journal posting of same journal → exactly 1 succeeds
 *   9-11.  Concurrent same-idempotency-key journal → one journal created
 *   12-13. Concurrent same-source-type+sourceId+eventType → one journal
 *   14-15. Concurrent period close → one period closed
 *   16-20. Additional repeat of critical scenarios
 *
 * Standalone Mongo (no transactions): safety comes from unique indexes and
 * atomic findOneAndUpdate with status guards.
 *
 * Run:  npx ts-node --transpile-only src/scripts/concurrent-accounting.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import Account from '../models/Account';
import JournalEntry from '../models/JournalEntry';
import AccountingPeriod from '../models/AccountingPeriod';
import * as accountingService from '../services/accountingService';

const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `ACCT-CONC-${Date.now()}`;

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   ✅ ${name}`);
  } else {
    fail++;
    console.log(`   ❌ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 300)}` : ''}`);
  }
}

async function runParallel(fns: (() => Promise<any>)[]): Promise<PromiseSettledResult<any>[]> {
  return Promise.allSettled(fns.map((fn) => fn()));
}

const SYSTEM_USER = new mongoose.Types.ObjectId('000000000000000000000001');

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  ACCOUNTING CONCURRENCY PROOF');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  await Promise.all([
    Account.syncIndexes(),
    JournalEntry.syncIndexes(),
    AccountingPeriod.syncIndexes(),
  ]);

  try {
    /* ════════════════════════════════════════════════════════════
       SECTION A — Concurrent account creation with same code
       ════════════════════════════════════════════════════════════ */
    console.log('A) Concurrent account creation (same code) — 4 rounds');

    for (const code of ['999', '998', '997', '996']) {
      const results = await runParallel(
        Array.from({ length: 10 }, (_, i) => () =>
          accountingService.createAccount({
            code,
            name: `Concurrent ${code} #${i}`,
            nameAr: `حساب متزامن ${code} #${i}`,
            type: 'asset',
            normalBalance: 'debit',
            description: `${TAG} code=${code}`,
          }).then((a) => ({ ok: true, id: String(a._id) }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `code=${code}: exactly 1 of 10 succeeds`,
        succeeded.length === 1,
        { succeeded: succeeded.length }
      );
    }

    /* ════════════════════════════════════════════════════════════
       SECTION B — Concurrent journal posting of same journal
       ════════════════════════════════════════════════════════════ */
    console.log('\nB) Concurrent journal posting — 4 journals');

    const cashAcct = await Account.findOne({ code: '1100' });
    const revAcct = await Account.findOne({ code: '4100' });

    if (cashAcct && revAcct) {
      for (let j = 0; j < 4; j++) {
        const journal = await accountingService.createJournal({
          description: `${TAG} post-race ${j}`,
          lines: [
            { accountId: String(cashAcct._id), debit: 100 + j },
            { accountId: String(revAcct._id), credit: 100 + j },
          ],
        });

        const results = await runParallel(
          Array.from({ length: 10 }, () => () =>
            accountingService.postJournal(String(journal._id), String(SYSTEM_USER))
              .then((j) => ({ ok: true, status: j.status }))
              .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
          )
        );
        const succeeded = results.filter(
          (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
        );
        check(
          `journal ${j}: exactly 1 of 10 posts`,
          succeeded.length === 1,
          { succeeded: succeeded.length }
        );
      }
    } else {
      console.log('   ⚠️  Skipping section B — Cash/Revenue accounts not found (run migrate first)');
    }

    /* ════════════════════════════════════════════════════════════
       SECTION C — Concurrent same-idempotency-key journal creation
       ════════════════════════════════════════════════════════════ */
    console.log('\nC) Concurrent same-idempotency-key — 2 rounds');

    if (cashAcct && revAcct) {
      for (let round = 0; round < 2; round++) {
        const idemKey = `idem-conc-${TAG}-${round}`;
        const results = await runParallel(
          Array.from({ length: 10 }, () => () =>
            accountingService.createJournal({
              description: `${TAG} idem race ${round}`,
              idempotencyKey: idemKey,
              lines: [
                { accountId: String(cashAcct._id), debit: 50 },
                { accountId: String(revAcct._id), credit: 50 },
              ],
            }).then((j) => ({ ok: true, id: String(j._id) }))
              .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
          )
        );
        const succeeded = results.filter(
          (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
        );
        const ids = succeeded.map((r) => (r as PromiseFulfilledResult<any>).value.id);
        check(
          `idem round ${round}: all return same journal`,
          ids.length === 10 && new Set(ids).size === 1,
          { uniqueIds: new Set(ids).size, total: ids.length }
        );
      }
    }

    /* ════════════════════════════════════════════════════════════
       SECTION D — Concurrent same-source anchor
       ════════════════════════════════════════════════════════════ */
    console.log('\nD) Concurrent same-source-type+sourceId+eventType — 2 rounds');

    if (cashAcct && revAcct) {
      for (let round = 0; round < 2; round++) {
        const srcId = new mongoose.Types.ObjectId();
        const results = await runParallel(
          Array.from({ length: 10 }, () => () =>
            accountingService.createJournal({
              description: `${TAG} source race ${round}`,
              sourceType: 'manual',
              sourceId: String(srcId),
              eventType: `test-event-${round}-${TAG}`,
              lines: [
                { accountId: String(cashAcct._id), debit: 75 },
                { accountId: String(revAcct._id), credit: 75 },
              ],
            }).then((j) => ({ ok: true, id: String(j._id) }))
              .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
          )
        );
        const succeeded = results.filter(
          (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
        );
        const ids = succeeded.map((r) => (r as PromiseFulfilledResult<any>).value.id);
        check(
          `source anchor round ${round}: all return same journal`,
          ids.length === 10 && new Set(ids).size === 1,
          { uniqueIds: new Set(ids).size, total: ids.length }
        );
      }
    }

    /* ════════════════════════════════════════════════════════════
       SECTION E — Concurrent period close
       ════════════════════════════════════════════════════════════ */
    console.log('\nE) Concurrent period close — 2 rounds');

    for (let round = 0; round < 2; round++) {
      const closeYear = 2097 + round;
      const closeMonth = 6;
      let period: any;
      try {
        period = await accountingService.createPeriod(closeYear, closeMonth);
      } catch {
        period = await AccountingPeriod.findOne({ year: closeYear, month: closeMonth });
      }

      if (period) {
        const results = await runParallel(
          Array.from({ length: 10 }, () => () =>
            accountingService.closePeriod(String(period._id), String(SYSTEM_USER))
              .then((p) => ({ ok: true, status: p.status }))
              .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
          )
        );
        const succeeded = results.filter(
          (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
        );
        check(
          `period close round ${round}: exactly 1 of 10 succeeds`,
          succeeded.length === 1,
          { succeeded: succeeded.length }
        );
      }
    }

    /* ════════════════════════════════════════════════════════════
       SECTION F — Additional repeat: concurrent account create
       ════════════════════════════════════════════════════════════ */
    console.log('\nF) Additional critical repeats');

    {
      const results = await runParallel(
        Array.from({ length: 10 }, (_, i) => () =>
          accountingService.createAccount({
            code: '888',
            name: `Repeat 888 #${i}`,
            nameAr: `تكرار 888 #${i}`,
            type: 'asset',
            normalBalance: 'debit',
          }).then((a) => ({ ok: true }))
            .catch((e: any) => ({ ok: false }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check('repeat: code=888 exactly 1 succeeds', succeeded.length === 1, succeeded.length);
    }

    {
      const results = await runParallel(
        Array.from({ length: 10 }, (_, i) => () =>
          accountingService.createAccount({
            code: '887',
            name: `Repeat 887 #${i}`,
            nameAr: `تكرار 887 #${i}`,
            type: 'asset',
            normalBalance: 'debit',
          }).then((a) => ({ ok: true }))
            .catch((e: any) => ({ ok: false }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check('repeat: code=887 exactly 1 succeeds', succeeded.length === 1, succeeded.length);
    }

    /* Repeat: concurrent journal post */
    if (cashAcct && revAcct) {
      const journal = await accountingService.createJournal({
        description: `${TAG} repeat post race`,
        lines: [
          { accountId: String(cashAcct._id), debit: 200 },
          { accountId: String(revAcct._id), credit: 200 },
        ],
      });
      const results = await runParallel(
        Array.from({ length: 10 }, () => () =>
          accountingService.postJournal(String(journal._id), String(SYSTEM_USER))
            .then((j) => ({ ok: true }))
            .catch((e: any) => ({ ok: false }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check('repeat: journal post exactly 1 succeeds', succeeded.length === 1, succeeded.length);
    }

    /* Repeat: concurrent idempotency key */
    if (cashAcct && revAcct) {
      const idemKey = `idem-repeat-${TAG}`;
      const results = await runParallel(
        Array.from({ length: 10 }, () => () =>
          accountingService.createJournal({
            description: `${TAG} idem repeat`,
            idempotencyKey: idemKey,
            lines: [
              { accountId: String(cashAcct._id), debit: 60 },
              { accountId: String(revAcct._id), credit: 60 },
            ],
          }).then((j) => ({ ok: true, id: String(j._id) }))
            .catch((e: any) => ({ ok: false }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      const ids = succeeded.map((r) => (r as PromiseFulfilledResult<any>).value.id);
      check('repeat: idempotency all return same journal', ids.length === 10 && new Set(ids).size === 1, { unique: new Set(ids).size });
    }

    /* Repeat: concurrent period close */
    {
      let period: any;
      try {
        period = await accountingService.createPeriod(2098, 3);
      } catch {
        period = await AccountingPeriod.findOne({ year: 2098, month: 3 });
      }
      if (period) {
        const results = await runParallel(
          Array.from({ length: 10 }, () => () =>
            accountingService.closePeriod(String(period._id), String(SYSTEM_USER))
              .then((p) => ({ ok: true }))
              .catch((e: any) => ({ ok: false }))
          )
        );
        const succeeded = results.filter(
          (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
        );
        check('repeat: period close exactly 1 succeeds', succeeded.length === 1, succeeded.length);
      }
    }

  } finally {
    /* ── Cleanup ───────────────────────────────────────────────── */
    console.log('\n▶ CLEANUP');
    await Account.deleteMany({ description: { $regex: TAG } });
    await JournalEntry.deleteMany({ description: { $regex: TAG } });
    await AccountingPeriod.deleteMany({ year: { $gte: 2097 } });
    console.log('  done');
  }

  /* ── Summary ──────────────────────────────────────────────── */
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULTS: ${pass} passed, ${fail} failed (${pass + fail} total)`);
  console.log('════════════════════════════════════════\n');
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
