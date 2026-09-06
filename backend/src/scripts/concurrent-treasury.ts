/**
 * CONCURRENCY PROOF — Treasury domain under parallel load (Phase 11)
 * ====================================================================
 * Proves the atomic guarded-update designs hold under races:
 *
 *   1-3.   Concurrent session opening on same drawer → exactly 1 succeeds
 *   4-5.   Concurrent movement recording with same idempotency key → exactly 1 stored
 *   6-8.   Concurrent deposit confirmations on same deposit → exactly 1 succeeds
 *   9-11.  Concurrent transfer approvals on same transfer → exactly 1 succeeds
 *   12-13. Concurrent same-account transfers → both fail (SAME_ACCOUNT_TRANSFER)
 *   14-15. Concurrent drawer creation with same number → exactly 1 succeeds
 *   16-17. Concurrent expense submissions → all succeed (no conflicts)
 *   18-19. Concurrent settlement approvals → exactly 1 succeeds
 *   20.    Concurrent daily close for same date → exactly 1 succeeds
 *
 * Standalone Mongo (no transactions): safety comes from unique indexes and
 * atomic findOneAndUpdate with status guards.
 *
 * Run:  npx ts-node --transpile-only src/scripts/concurrent-treasury.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import CashDrawer from '../models/CashDrawer';
import CashierSession from '../models/CashierSession';
import CashMovement from '../models/CashMovement';
import CashDeposit from '../models/CashDeposit';
import TreasuryTransfer from '../models/TreasuryTransfer';
import Expense from '../models/Expense';
import TreasuryAccount from '../models/TreasuryAccount';
import SupplierSettlement from '../models/SupplierSettlement';
import DailyFinancialClose from '../models/DailyFinancialClose';
import Account from '../models/Account';
import User from '../models/User';
import Supplier from '../models/Supplier';
import * as treasuryService from '../services/treasuryService';
import * as expenseService from '../services/expenseService';
import * as supplierSettlementService from '../services/supplierSettlementService';

const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `TREASURY-CONC-${Date.now()}`;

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

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  TREASURY CONCURRENCY PROOF');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  await Promise.all([
    CashDrawer.syncIndexes(),
    CashierSession.syncIndexes(),
    CashMovement.syncIndexes(),
    CashDeposit.syncIndexes(),
    TreasuryTransfer.syncIndexes(),
    Expense.syncIndexes(),
    SupplierSettlement.syncIndexes(),
    DailyFinancialClose.syncIndexes(),
  ]);

  /* ═══════════════════════════════════════════════════════════════
     PREREQUISITE DATA
     ═══════════════════════════════════════════════════════════════ */
  console.log('▸ Creating prerequisite data…');

  const user = await User.create({
    name: `${TAG} User`,
    email: `treasury-conc-${Date.now()}@test.local`,
    password: 'hashed',
    role: 'admin',
  });

  const glAccount = await Account.create({
    code: '1199',
    name: `${TAG} GL Account`,
    nameAr: `حساب GL ${TAG}`,
    type: 'asset',
    normalBalance: 'debit',
    level: 0,
    description: `${TAG}`,
  });

  const treasuryAcc1 = await treasuryService.createTreasuryAccount({
    accountNumber: `TA-CONC-1-${Date.now()}`,
    accountName: `${TAG} Treasury 1`,
    type: 'cash_vault',
    glAccountId: String(glAccount._id),
    createdBy: String(user._id),
  });

  const treasuryAcc2 = await treasuryService.createTreasuryAccount({
    accountNumber: `TA-CONC-2-${Date.now()}`,
    accountName: `${TAG} Treasury 2`,
    type: 'bank',
    glAccountId: String(glAccount._id),
    createdBy: String(user._id),
  });

  const drawer = await treasuryService.createDrawer({
    drawerNumber: `DR-CONC-${Date.now()}`,
    drawerName: `${TAG} Main Drawer`,
    createdBy: String(user._id),
  });

  const supplier = await Supplier.create({
    code: `SUPCONC${Date.now()}`,
    name: `${TAG} Supplier`,
    phone: '5550001',
  });

  try {
    /* ════════════════════════════════════════════════════════════
       SECTION 1-3 — Concurrent session opening on same drawer
       ════════════════════════════════════════════════════════════ */
    console.log('\n1-3) Concurrent session opening on same drawer — 3 rounds');

    for (let round = 0; round < 3; round++) {
      const results = await runParallel(
        Array.from({ length: 10 }, (_, i) => () =>
          treasuryService.openSession({
            drawerId: String(drawer._id),
            cashierId: String(user._id),
            openingBalance: 1000 + i,
            notes: `${TAG} session race ${round}-${i}`,
            createdBy: String(user._id),
          }).then((s) => ({ ok: true, id: String(s._id) }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `session open round ${round}: exactly 1 of 10 succeeds`,
        succeeded.length === 1,
        { succeeded: succeeded.length }
      );

      // Close the opened session to allow next round
      if (succeeded.length === 1) {
        const sessionId = (succeeded[0] as PromiseFulfilledResult<any>).value.id;
        await treasuryService.closeSession({
          sessionId,
          actualClosingBalance: 1000,
          closingUserId: String(user._id),
          notes: `${TAG} auto-close`,
        });
      }
    }

    /* ════════════════════════════════════════════════════════════
       SECTION 4-5 — Concurrent movement with same idempotency key
       ════════════════════════════════════════════════════════════ */
    console.log('\n4-5) Concurrent movement recording (same idempotency key) — 2 rounds');

    // Open a session for movement recording
    const moveSession = await treasuryService.openSession({
      drawerId: String(drawer._id),
      cashierId: String(user._id),
      openingBalance: 5000,
      notes: `${TAG} movement session`,
      createdBy: String(user._id),
    });

    for (let round = 0; round < 2; round++) {
      const idemKey = `idem-movement-${TAG}-${round}`;
      const results = await runParallel(
        Array.from({ length: 10 }, () => () =>
          treasuryService.recordMovement({
            movementType: 'collection',
            drawerId: String(drawer._id),
            sessionId: String(moveSession._id),
            amount: 100 + round,
            description: `${TAG} movement race ${round}`,
            idempotencyKey: idemKey,
            createdBy: String(user._id),
          }).then((m) => ({ ok: true, id: String(m._id) }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      const ids = succeeded.map((r) => (r as PromiseFulfilledResult<any>).value.id);
      check(
        `movement idem round ${round}: all return same document`,
        ids.length === 10 && new Set(ids).size === 1,
        { uniqueIds: new Set(ids).size, total: ids.length }
      );
    }

    /* ════════════════════════════════════════════════════════════
       SECTION 6-8 — Concurrent deposit confirmations
       ════════════════════════════════════════════════════════════ */
    console.log('\n6-8) Concurrent deposit confirmations — 3 deposits');

    for (let d = 0; d < 3; d++) {
      const deposit = await treasuryService.createDeposit({
        drawerId: String(drawer._id),
        sessionId: String(moveSession._id),
        treasuryAccountId: String(treasuryAcc1._id),
        amount: 500 + d,
        depositedBy: String(user._id),
        notes: `${TAG} deposit race ${d}`,
        createdBy: String(user._id),
      });

      const results = await runParallel(
        Array.from({ length: 10 }, () => () =>
          treasuryService.confirmDeposit({
            depositId: String(deposit._id),
            confirmedBy: String(user._id),
          }).then((dep) => ({ ok: true, status: dep.status }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `deposit ${d}: exactly 1 of 10 confirms`,
        succeeded.length === 1,
        { succeeded: succeeded.length }
      );
    }

    /* ════════════════════════════════════════════════════════════
       SECTION 9-11 — Concurrent transfer approvals
       ════════════════════════════════════════════════════════════ */
    console.log('\n9-11) Concurrent transfer approvals — 3 transfers');

    for (let t = 0; t < 3; t++) {
      const transfer = await treasuryService.createTransfer({
        fromAccountId: String(treasuryAcc2._id),
        toAccountId: String(treasuryAcc1._id),
        amount: 200 + t,
        purpose: `${TAG} transfer race ${t}`,
        createdBy: String(user._id),
      });

      const results = await runParallel(
        Array.from({ length: 10 }, () => () =>
          treasuryService.approveTransfer({
            transferId: String(transfer._id),
            approvedBy: String(user._id),
          }).then((tr) => ({ ok: true, status: tr.status }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `transfer ${t}: exactly 1 of 10 approves`,
        succeeded.length === 1,
        { succeeded: succeeded.length }
      );
    }

    /* ════════════════════════════════════════════════════════════
       SECTION 12-13 — Concurrent same-account transfers (must fail)
       ════════════════════════════════════════════════════════════ */
    console.log('\n12-13) Concurrent same-account transfers — 2 rounds');

    for (let round = 0; round < 2; round++) {
      const results = await runParallel(
        Array.from({ length: 10 }, () => () =>
          treasuryService.createTransfer({
            fromAccountId: String(treasuryAcc1._id),
            toAccountId: String(treasuryAcc1._id),
            amount: 50,
            purpose: `${TAG} same-account race ${round}`,
            createdBy: String(user._id),
          }).then((t) => ({ ok: true }))
            .catch((e: any) => ({ ok: false, code: e.code || e.message?.slice(0, 60) }))
        )
      );
      const failed = results.filter(
        (r) => r.status === 'fulfilled' && !(r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `same-account round ${round}: all 10 fail (SAME_ACCOUNT_TRANSFER)`,
        failed.length === 10,
        { failed: failed.length }
      );
    }

    /* ════════════════════════════════════════════════════════════
       SECTION 14-15 — Concurrent drawer creation (same number)
       ════════════════════════════════════════════════════════════ */
    console.log('\n14-15) Concurrent drawer creation (same number) — 2 rounds');

    for (let round = 0; round < 2; round++) {
      const drawerNum = `DR-DUP-${TAG}-${round}`;
      const results = await runParallel(
        Array.from({ length: 10 }, (_, i) => () =>
          treasuryService.createDrawer({
            drawerNumber: drawerNum,
            drawerName: `${TAG} Dup Drawer ${round} #${i}`,
            createdBy: String(user._id),
          }).then((d) => ({ ok: true, id: String(d._id) }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `drawer number=${drawerNum}: exactly 1 of 10 succeeds`,
        succeeded.length === 1,
        { succeeded: succeeded.length }
      );
    }

    /* ════════════════════════════════════════════════════════════
       SECTION 16-17 — Concurrent expense submissions (no conflicts)
       ════════════════════════════════════════════════════════════ */
    console.log('\n16-17) Concurrent expense submissions — 2 rounds');

    for (let round = 0; round < 2; round++) {
      const expenses = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          expenseService.createExpense({
            title: `${TAG} Expense ${round}-${i}`,
            category: 'operational',
            amount: 100 + i,
            taxAmount: 15,
            createdBy: String(user._id),
          })
        )
      );

      const results = await runParallel(
        expenses.map((exp) => () =>
          expenseService.submitExpense(String(exp._id), String(user._id))
            .then((e) => ({ ok: true, status: e.status }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `expense round ${round}: all 10 submit successfully`,
        succeeded.length === 10,
        { succeeded: succeeded.length }
      );
    }

    /* ════════════════════════════════════════════════════════════
       SECTION 18-19 — Concurrent settlement approvals
       ════════════════════════════════════════════════════════════ */
    console.log('\n18-19) Concurrent settlement approvals — 2 rounds');

    for (let round = 0; round < 2; round++) {
      const settlement = await supplierSettlementService.createSettlement({
        supplierId: String(supplier._id),
        amount: 1000 + round,
        paymentMethod: 'bank_transfer',
        notes: `${TAG} settlement race ${round}`,
        createdBy: String(user._id),
      });

      await supplierSettlementService.submitSettlement(String(settlement._id), String(user._id));

      const results = await runParallel(
        Array.from({ length: 10 }, () => () =>
          supplierSettlementService.approveSettlement({
            settlementId: String(settlement._id),
            approvedBy: String(user._id),
          }).then((s) => ({ ok: true, status: s.status }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `settlement ${round}: exactly 1 of 10 approves`,
        succeeded.length === 1,
        { succeeded: succeeded.length }
      );
    }

    /* ════════════════════════════════════════════════════════════
       SECTION 20 — Concurrent daily close for same date
       ════════════════════════════════════════════════════════════ */
    console.log('\n20) Concurrent daily close for same date');

    const closeDate = new Date('2099-12-31T00:00:00.000Z');
    {
      const results = await runParallel(
        Array.from({ length: 10 }, () => () =>
          treasuryService.createDailyClose({
            closeDate,
            createdBy: String(user._id),
          }).then((c) => ({ ok: true, id: String(c._id) }))
            .catch((e: any) => ({ ok: false, msg: e.message?.slice(0, 80) }))
        )
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.ok
      );
      check(
        `daily close: exactly 1 of 10 succeeds`,
        succeeded.length === 1,
        { succeeded: succeeded.length }
      );
    }

  } finally {
    /* ── Cleanup ───────────────────────────────────────────────── */
    console.log('\n▶ CLEANUP');
    await CashDrawer.deleteMany({ drawerName: { $regex: TAG } });
    await CashierSession.deleteMany({ notes: { $regex: TAG } });
    await CashMovement.deleteMany({ description: { $regex: TAG } });
    await CashDeposit.deleteMany({ notes: { $regex: TAG } });
    await TreasuryTransfer.deleteMany({ purpose: { $regex: TAG } });
    await Expense.deleteMany({ title: { $regex: TAG } });
    await SupplierSettlement.deleteMany({ notes: { $regex: TAG } });
    await DailyFinancialClose.deleteMany({ closeDate: new Date('2099-12-31T00:00:00.000Z') });
    await Supplier.deleteMany({ name: { $regex: TAG } });
    await Account.deleteMany({ description: { $regex: TAG } });
    await User.deleteMany({ email: { $regex: 'treasury-conc-' } });
    await TreasuryAccount.deleteMany({ accountName: { $regex: TAG } });
    console.log('  done');
  }

  /* ── Summary ──────────────────────────────────────────────── */
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULTS: ${pass} passed, ${fail} failed (${pass + fail} total)`);
  console.log('════════════════════════════════════════\n');
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
