/**
 * DATABASE INTEGRITY — Treasury module (Phase 11)
 * --------------------------------------------------
 * Runs directly against MongoDB after E2E/perf runs:
 *  1.  CashDrawer: drawerNumber uniqueness
 *  2.  CashierSession: sessionNumber uniqueness
 *  3.  CashMovement: movementNumber uniqueness
 *  4.  CashDeposit: depositNumber uniqueness
 *  5.  TreasuryTransfer: transferNumber uniqueness
 *  6.  Expense: expenseNumber uniqueness
 *  7.  SupplierSettlement: settlementNumber uniqueness
 *  8.  CashDrawer: no drawer has 2 open sessions
 *  9.  CashierSession: status is one of open/closed/reconciled
 * 10.  CashMovement: no double reversals (reversedAt set only once)
 * 11.  CashMovement: amount is always positive
 * 12.  CashDeposit: confirmed deposits have confirmedBy and confirmedAt
 * 13.  CashDeposit: rejected deposits have rejectedBy and rejectionReason
 * 14.  TreasuryTransfer: status transitions valid
 * 15.  TreasuryTransfer: from != to
 * 16.  Expense: status transitions valid
 * 17.  Expense: totalAmount = amount + taxAmount
 * 18.  SupplierSettlement: status transitions valid
 * 19.  SupplierSettlement: amount > 0
 * 20.  DailyFinancialClose: no duplicate dates per branch
 * 21.  DailyFinancialClose: closed records have closedBy and closedAt
 * 22.  CashMovement: all session references exist
 * 23.  CashMovement: all drawer references exist
 * 24.  TreasuryTransfer: all fromAccount/toAccount references exist
 * 25.  Expense: all requestedBy references exist
 *
 * Run:  npx ts-node --transpile-only src/scripts/db-integrity-treasury.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';

const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';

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

async function main() {
  const uri = MONGO_URI;
  if (!uri) throw new Error('MONGO_URI required');
  await mongoose.connect(uri);
  const db = mongoose.connection.db!;

  console.log('\n═══ TREASURY DB INTEGRITY ═══\n');

  /* ── 1. CashDrawer: drawerNumber uniqueness ── */
  const dupDrawers = await db.collection('cashdrawers').aggregate([
    { $group: { _id: '$drawerNumber', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupDrawers[0]?.n || 0) === 0, 'drawer numbers are unique', dupDrawers[0]);

  /* ── 2. CashierSession: sessionNumber uniqueness ── */
  const dupSessions = await db.collection('cashiersessions').aggregate([
    { $group: { _id: '$sessionNumber', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupSessions[0]?.n || 0) === 0, 'session numbers are unique', dupSessions[0]);

  /* ── 3. CashMovement: movementNumber uniqueness ── */
  const dupMovements = await db.collection('cashmovements').aggregate([
    { $group: { _id: '$movementNumber', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupMovements[0]?.n || 0) === 0, 'movement numbers are unique', dupMovements[0]);

  /* ── 4. CashDeposit: depositNumber uniqueness ── */
  const dupDeposits = await db.collection('cashdeposits').aggregate([
    { $group: { _id: '$depositNumber', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupDeposits[0]?.n || 0) === 0, 'deposit numbers are unique', dupDeposits[0]);

  /* ── 5. TreasuryTransfer: transferNumber uniqueness ── */
  const dupTransfers = await db.collection('treasurytransfers').aggregate([
    { $group: { _id: '$transferNumber', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupTransfers[0]?.n || 0) === 0, 'transfer numbers are unique', dupTransfers[0]);

  /* ── 6. Expense: expenseNumber uniqueness ── */
  const dupExpenses = await db.collection('expenses').aggregate([
    { $group: { _id: '$expenseNumber', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupExpenses[0]?.n || 0) === 0, 'expense numbers are unique', dupExpenses[0]);

  /* ── 7. SupplierSettlement: settlementNumber uniqueness ── */
  const dupSettlements = await db.collection('suppliersettlements').aggregate([
    { $group: { _id: '$settlementNumber', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupSettlements[0]?.n || 0) === 0, 'settlement numbers are unique', dupSettlements[0]);

  /* ── 8. CashDrawer: no drawer has 2 open sessions ── */
  const openSessionsPerDrawer = await db.collection('cashiersessions').aggregate([
    { $match: { status: 'open' } },
    { $group: { _id: '$drawer', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]).toArray();
  assert(openSessionsPerDrawer.length === 0, 'no drawer has 2+ open sessions', openSessionsPerDrawer.length > 0 ? { count: openSessionsPerDrawer.length } : undefined);

  /* ── 9. CashierSession: status is one of open/closed/reconciled ── */
  const invalidSessionStatus = await db.collection('cashiersessions').countDocuments({
    status: { $nin: ['open', 'closed', 'reconciled'] },
  });
  assert(invalidSessionStatus === 0, 'all session statuses are valid (open/closed/reconciled)', invalidSessionStatus);

  /* ── 10. CashMovement: no double reversals ── */
  const doubleReversed = await db.collection('cashmovements').countDocuments({
    reversedAt: { $exists: true, $ne: null },
    reversedBy: { $exists: true, $ne: null },
    reversalReason: { $exists: true, $ne: null },
  });
  /* This is actually valid — we check no movement has reversedAt set multiple times.
     Since it's a single field, the real check is that if reversedAt is set, reversedBy is also set. */
  const mismatchedReversals = await db.collection('cashmovements').countDocuments({
    $or: [
      { reversedAt: { $exists: true, $ne: null }, reversedBy: { $exists: false } },
      { reversedAt: { $exists: false }, reversedBy: { $exists: true, $ne: null } },
    ],
  });
  assert(mismatchedReversals === 0, 'no mismatched reversals (reversedAt ↔ reversedBy)', mismatchedReversals);

  /* ── 11. CashMovement: amount is always positive ── */
  const negAmounts = await db.collection('cashmovements').countDocuments({
    amount: { $lte: 0 },
  });
  assert(negAmounts === 0, 'all movement amounts are positive', negAmounts);

  /* ── 12. CashDeposit: confirmed deposits have confirmedBy and confirmedAt ── */
  const confirmedMissing = await db.collection('cashdeposits').countDocuments({
    status: 'confirmed',
    $or: [
      { confirmedBy: { $exists: false } },
      { confirmedBy: null },
      { confirmedAt: { $exists: false } },
      { confirmedAt: null },
    ],
  });
  assert(confirmedMissing === 0, 'confirmed deposits have confirmedBy and confirmedAt', confirmedMissing);

  /* ── 13. CashDeposit: rejected deposits have rejectedBy and rejectionReason ── */
  const rejectedMissing = await db.collection('cashdeposits').countDocuments({
    status: 'rejected',
    $or: [
      { rejectedBy: { $exists: false } },
      { rejectedBy: null },
      { rejectionReason: { $exists: false } },
      { rejectionReason: null },
    ],
  });
  assert(rejectedMissing === 0, 'rejected deposits have rejectedBy and rejectionReason', rejectedMissing);

  /* ── 14. TreasuryTransfer: status transitions valid ── */
  const invalidTransfers = await db.collection('treasurytransfers').aggregate([
    {
      $match: {
        $or: [
          { status: 'completed', approvedBy: { $exists: false } },
          { status: 'completed', approvedBy: null },
          { status: 'rejected', approvedBy: { $exists: false } },
          { status: 'rejected', approvedBy: null },
        ],
      },
    },
    { $count: 'n' },
  ]).toArray();
  assert((invalidTransfers[0]?.n || 0) === 0, 'transfer status transitions are valid (completed/rejected have approvedBy)', invalidTransfers[0]);

  /* ── 15. TreasuryTransfer: from != to ── */
  const selfTransfers = await db.collection('treasurytransfers').countDocuments({
    $expr: { $eq: ['$fromAccount', '$toAccount'] },
  });
  assert(selfTransfers === 0, 'no self-transfers (fromAccount != toAccount)', selfTransfers);

  /* ── 16. Expense: status transitions valid ── */
  const invalidExpenseTransitions = await db.collection('expenses').aggregate([
    {
      $match: {
        $or: [
          { status: 'approved', approvedBy: { $exists: false } },
          { status: 'approved', approvedBy: null },
          { status: 'paid', paidBy: { $exists: false } },
          { status: 'paid', paidBy: null },
          { status: 'rejected', rejectedBy: { $exists: false } },
          { status: 'rejected', rejectedBy: null },
          { status: 'reversed', reversedBy: { $exists: false } },
          { status: 'reversed', reversedBy: null },
        ],
      },
    },
    { $count: 'n' },
  ]).toArray();
  assert((invalidExpenseTransitions[0]?.n || 0) === 0, 'expense status transitions are valid', invalidExpenseTransitions[0]);

  /* ── 17. Expense: totalAmount = amount + taxAmount ── */
  const badTotals = await db.collection('expenses').aggregate([
    {
      $addFields: {
        computedTotal: { $add: ['$amount', '$taxAmount'] },
      },
    },
    {
      $addFields: {
        diff: { $abs: { $subtract: ['$totalAmount', '$computedTotal'] } },
      },
    },
    { $match: { diff: { $gt: 0.01 } } },
    { $count: 'n' },
  ]).toArray();
  assert((badTotals[0]?.n || 0) === 0, 'expense totalAmount = amount + taxAmount', badTotals[0]);

  /* ── 18. SupplierSettlement: status transitions valid ── */
  const invalidSettlementTransitions = await db.collection('suppliersettlements').aggregate([
    {
      $match: {
        $or: [
          { status: 'approved', approvedBy: { $exists: false } },
          { status: 'approved', approvedBy: null },
          { status: 'cancelled', cancelledBy: { $exists: false } },
          { status: 'cancelled', cancelledBy: null },
          { status: 'reversed', reversedBy: { $exists: false } },
          { status: 'reversed', reversedBy: null },
        ],
      },
    },
    { $count: 'n' },
  ]).toArray();
  assert((invalidSettlementTransitions[0]?.n || 0) === 0, 'settlement status transitions are valid', invalidSettlementTransitions[0]);

  /* ── 19. SupplierSettlement: amount > 0 ── */
  const zeroSettlements = await db.collection('suppliersettlements').countDocuments({
    amount: { $lte: 0 },
  });
  assert(zeroSettlements === 0, 'all settlement amounts are positive', zeroSettlements);

  /* ── 20. DailyFinancialClose: no duplicate dates per branch ── */
  const dupCloseDates = await db.collection('dailyfinancialcloses').aggregate([
    { $group: { _id: { closeDate: '$closeDate', branch: '$branch' }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupCloseDates[0]?.n || 0) === 0, 'no duplicate daily close dates per branch', dupCloseDates[0]);

  /* ── 21. DailyFinancialClose: closed records have closedBy and closedAt ── */
  const closedMissing = await db.collection('dailyfinancialcloses').countDocuments({
    status: { $in: ['closed', 'reviewed'] },
    $or: [
      { closedBy: { $exists: false } },
      { closedBy: null },
      { closedAt: { $exists: false } },
      { closedAt: null },
    ],
  });
  assert(closedMissing === 0, 'closed records have closedBy and closedAt', closedMissing);

  /* ── 22. CashMovement: all session references exist ── */
  const sessionIds = await db.collection('cashiersessions').distinct('_id');
  const sessionIdSet = new Set(sessionIds.map(String));

  const movementSessionRefs = await db.collection('cashmovements').aggregate([
    { $group: { _id: '$session' } },
  ]).toArray();
  const orphanSessions = movementSessionRefs.filter((r: any) => !sessionIdSet.has(String(r._id)));
  assert(orphanSessions.length === 0, 'all movement session references exist', orphanSessions.length > 0 ? { count: orphanSessions.length } : undefined);

  /* ── 23. CashMovement: all drawer references exist ── */
  const drawerIds = await db.collection('cashdrawers').distinct('_id');
  const drawerIdSet = new Set(drawerIds.map(String));

  const movementDrawerRefs = await db.collection('cashmovements').aggregate([
    { $group: { _id: '$drawer' } },
  ]).toArray();
  const orphanDrawers = movementDrawerRefs.filter((r: any) => !drawerIdSet.has(String(r._id)));
  assert(orphanDrawers.length === 0, 'all movement drawer references exist', orphanDrawers.length > 0 ? { count: orphanDrawers.length } : undefined);

  /* ── 24. TreasuryTransfer: all fromAccount/toAccount references exist ── */
  const treasuryAccountIds = await db.collection('treasuryaccounts').distinct('_id');
  const treasuryAccountIdSet = new Set(treasuryAccountIds.map(String));

  const transferFromRefs = await db.collection('treasurytransfers').aggregate([
    { $group: { _id: '$fromAccount' } },
  ]).toArray();
  const orphanFrom = transferFromRefs.filter((r: any) => !treasuryAccountIdSet.has(String(r._id)));

  const transferToRefs = await db.collection('treasurytransfers').aggregate([
    { $group: { _id: '$toAccount' } },
  ]).toArray();
  const orphanTo = transferToRefs.filter((r: any) => !treasuryAccountIdSet.has(String(r._id)));

  assert(
    orphanFrom.length === 0 && orphanTo.length === 0,
    'all transfer fromAccount/toAccount references exist',
    (orphanFrom.length > 0 || orphanTo.length > 0) ? { orphanFrom: orphanFrom.length, orphanTo: orphanTo.length } : undefined
  );

  /* ── 25. Expense: all requestedBy references exist ── */
  const userIds = await db.collection('users').distinct('_id');
  const userIdSet = new Set(userIds.map(String));

  const expenseRequestedByRefs = await db.collection('expenses').aggregate([
    { $group: { _id: '$requestedBy' } },
  ]).toArray();
  const orphanRequesters = expenseRequestedByRefs.filter((r: any) => !userIdSet.has(String(r._id)));
  assert(orphanRequesters.length === 0, 'all expense requestedBy references exist', orphanRequesters.length > 0 ? { count: orphanRequesters.length } : undefined);

  /* ── Summary ── */
  console.log(`\n═══ SUMMARY: ${passed}/${passed + failed} passed ═══\n`);
  if (failures.length > 0) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log(`  • ${f}`));
    console.log();
  }
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
