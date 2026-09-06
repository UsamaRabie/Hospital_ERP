/**
 * DATABASE INTEGRITY — Accounting module (Phase 11)
 * --------------------------------------------------
 * Runs directly against MongoDB after E2E/perf runs:
 *  - Journal number uniqueness
 *  - Account code uniqueness
 *  - Posted entries balanced (Σdebit = Σcredit)
 *  - No negative amounts
 *  - No line with both debit > 0 AND credit > 0
 *  - No line with both debit = 0 AND credit = 0
 *  - Posted journals have postedAt
 *  - Reversed journals have reversedBy
 *  - Source anchor uniqueness
 *  - No orphan account references
 *  - Closed periods have no draft entries
 *  - Trial balance balanced
 *  - Balance sheet equation
 *  - Reversals correctly compensate
 *  - Account types and normal balances
 *  - Parent-child integrity
 *  - Period validity
 *
 * Run:  npx ts-node --transpile-only src/scripts/db-integrity-accounting.ts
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

  console.log('\n═══ ACCOUNTING DB INTEGRITY ═══\n');

  /* ── 1. Journal numbers unique ── */
  const dupJournals = await db.collection('journalentries').aggregate([
    { $group: { _id: '$journalNumber', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupJournals[0]?.n || 0) === 0, 'journal numbers are unique', dupJournals[0]);

  /* ── 2. Account codes unique ── */
  const dupAccounts = await db.collection('accounts').aggregate([
    { $group: { _id: '$code', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupAccounts[0]?.n || 0) === 0, 'account codes are unique', dupAccounts[0]);

  /* ── 3. Posted entries balanced (Σdebit = Σcredit per journal) ── */
  const unbalancedPosted = await db.collection('journalentries').aggregate([
    { $match: { status: 'posted' } },
    { $addFields: { diff: { $subtract: ['$totalDebit', '$totalCredit'] } } },
    { $match: { diff: { $ne: 0 } } },
    { $count: 'n' },
  ]).toArray();
  assert((unbalancedPosted[0]?.n || 0) === 0, 'posted entries are balanced (totalDebit = totalCredit)', unbalancedPosted[0]);

  /* ── 4. No negative debit amounts ── */
  const negDebit = await db.collection('journalentries').aggregate([
    { $unwind: '$lines' },
    { $match: { 'lines.debit': { $lt: 0 } } },
    { $count: 'n' },
  ]).toArray();
  assert((negDebit[0]?.n || 0) === 0, 'no negative debit amounts in journal lines', negDebit[0]);

  /* ── 5. No negative credit amounts ── */
  const negCredit = await db.collection('journalentries').aggregate([
    { $unwind: '$lines' },
    { $match: { 'lines.credit': { $lt: 0 } } },
    { $count: 'n' },
  ]).toArray();
  assert((negCredit[0]?.n || 0) === 0, 'no negative credit amounts in journal lines', negCredit[0]);

  /* ── 6. No line with both debit > 0 AND credit > 0 ── */
  const bothSides = await db.collection('journalentries').aggregate([
    { $unwind: '$lines' },
    { $match: { $and: [{ 'lines.debit': { $gt: 0 } }, { 'lines.credit': { $gt: 0 } }] } },
    { $count: 'n' },
  ]).toArray();
  assert((bothSides[0]?.n || 0) === 0, 'no line with both debit > 0 AND credit > 0', bothSides[0]);

  /* ── 7. No line with both debit = 0 AND credit = 0 ── */
  const zeroLines = await db.collection('journalentries').aggregate([
    { $unwind: '$lines' },
    { $match: { $and: [{ 'lines.debit': { $eq: 0 } }, { 'lines.credit': { $eq: 0 } }] } },
    { $count: 'n' },
  ]).toArray();
  assert((zeroLines[0]?.n || 0) === 0, 'no line with both debit = 0 AND credit = 0', zeroLines[0]);

  /* ── 8. Posted journals have postedAt set ── */
  const postedNoTimestamp = await db.collection('journalentries').countDocuments({
    status: 'posted',
    $or: [{ postedAt: null }, { postedAt: { $exists: false } }],
  });
  assert(postedNoTimestamp === 0, 'posted journals have postedAt set', postedNoTimestamp);

  /* ── 9. Reversed journals have reversedBy set ── */
  const reversedNoBy = await db.collection('journalentries').countDocuments({
    status: 'reversed',
    $or: [{ reversedBy: null }, { reversedBy: { $exists: false } }],
  });
  assert(reversedNoBy === 0, 'reversed journals have reversedBy set', reversedNoBy);

  /* ── 10. Source anchors unique (sourceType+sourceId+eventType where all exist) ── */
  const dupAnchors = await db.collection('journalentries').aggregate([
    { $match: { sourceType: { $exists: true, $ne: null }, sourceId: { $exists: true, $ne: null }, eventType: { $exists: true, $ne: null } } },
    { $group: { _id: { sourceType: '$sourceType', sourceId: '$sourceId', eventType: '$eventType' }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'n' },
  ]).toArray();
  assert((dupAnchors[0]?.n || 0) === 0, 'source anchors (sourceType+sourceId+eventType) are unique', dupAnchors[0]);

  /* ── 11. No orphan account references in journal lines ── */
  const allAccountIds = await db.collection('accounts').distinct('_id');
  const accountIdSet = new Set(allAccountIds.map(String));

  const lineRefs = await db.collection('journalentries').aggregate([
    { $unwind: '$lines' },
    { $group: { _id: '$lines.account' } },
  ]).toArray();
  const orphanAccounts = lineRefs.filter((r: any) => !accountIdSet.has(String(r._id)));
  assert(orphanAccounts.length === 0, 'no orphan account references in journal lines', orphanAccounts.map((o: any) => String(o._id)));

  /* ── 12. Closed periods have no draft entries within date range ── */
  const closedPeriods = await db.collection('accountingperiods').find({ status: 'closed' }).toArray();
  let draftsInClosed = 0;
  for (const period of closedPeriods) {
    const count = await db.collection('journalentries').countDocuments({
      status: 'draft',
      entryDate: { $gte: period.startDate, $lte: period.endDate },
    });
    draftsInClosed += count;
  }
  assert(draftsInClosed === 0, 'closed periods have no draft entries within date range', draftsInClosed);

  /* ── 13. Trial balance balanced (grand totals) ── */
  const tbAgg = await db.collection('journalentries').aggregate([
    { $match: { status: 'posted' } },
    { $unwind: '$lines' },
    { $group: { _id: null, totalDebit: { $sum: '$lines.debit' }, totalCredit: { $sum: '$lines.credit' } } },
  ]).toArray();
  if (tbAgg.length > 0) {
    const diff = Math.abs(tbAgg[0].totalDebit - tbAgg[0].totalCredit);
    assert(diff < 0.01, 'trial balance grand totals are balanced', { debit: tbAgg[0].totalDebit, credit: tbAgg[0].totalCredit, diff });
  } else {
    assert(true, 'trial balance balanced (no posted entries — vacuously true)');
  }

  /* ── 14. Balance sheet equation holds ── */
  const bsAgg = await db.collection('journalentries').aggregate([
    { $match: { status: 'posted' } },
    { $unwind: '$lines' },
    {
      $lookup: {
        from: 'accounts',
        localField: 'lines.account',
        foreignField: '_id',
        as: 'accountDoc',
      },
    },
    { $unwind: '$accountDoc' },
    { $match: { 'accountDoc.type': { $in: ['asset', 'liability', 'equity'] } } },
    {
      $group: {
        _id: '$accountDoc.type',
        totalDebit: { $sum: '$lines.debit' },
        totalCredit: { $sum: '$lines.credit' },
      },
    },
  ]).toArray();

  let totalAssets = 0;
  let totalLiab = 0;
  let totalEquity = 0;
  for (const row of bsAgg) {
    const net = row.totalDebit - row.totalCredit;
    if (row._id === 'asset') totalAssets += net;
    else if (row._id === 'liability') totalLiab += net;
    else if (row._id === 'equity') totalEquity += net;
  }
  const bsDiff = Math.abs(totalAssets - (totalLiab + totalEquity));
  assert(bsDiff < 0.01, 'balance sheet equation holds (assets = liabilities + equity)', { assets: totalAssets, liabilities: totalLiab, equity: totalEquity, diff: bsDiff });

  /* ── 15. Reversals correctly compensate originals ── */
  const reversedEntries = await db.collection('journalentries').find({ status: 'reversed', reversalEntry: { $exists: true, $ne: null } }).toArray();
  let reversalErrors = 0;
  for (const entry of reversedEntries) {
    const reversal = await db.collection('journalentries').findOne({ _id: entry.reversalEntry });
    if (!reversal || reversal.status !== 'posted') {
      reversalErrors++;
      continue;
    }
    if (Math.abs(entry.totalDebit - reversal.totalCredit) > 0.01) reversalErrors++;
    if (Math.abs(entry.totalCredit - reversal.totalDebit) > 0.01) reversalErrors++;
  }
  assert(reversalErrors === 0, 'reversals correctly compensate originals', reversalErrors > 0 ? { errors: reversalErrors, total: reversedEntries.length } : undefined);

  /* ── 16. No duplicate source journals (same sourceType+sourceId+eventType creating separate documents) ── */
  const dupSourceJournals = await db.collection('journalentries').aggregate([
    { $match: { sourceType: { $exists: true, $ne: null }, sourceId: { $exists: true, $ne: null }, eventType: { $nin: ['reversal', null], $exists: true } } },
    { $group: { _id: { st: '$sourceType', si: '$sourceId', et: '$eventType' }, n: { $sum: 1 }, ids: { $push: '$_id' } } },
    { $match: { n: { $gt: 1 } } },
  ]).toArray();
  assert((dupSourceJournals.length || 0) === 0, 'no duplicate source journals (non-reversal)', dupSourceJournals.length);

  /* ── 17. All accounts have valid type ── */
  const validTypes = ['asset', 'liability', 'equity', 'revenue', 'expense'];
  const invalidTypeAccounts = await db.collection('accounts').countDocuments({ type: { $nin: validTypes } });
  assert(invalidTypeAccounts === 0, 'all accounts have valid type', invalidTypeAccounts);

  /* ── 18. All accounts have valid normalBalance ── */
  const validBalances = ['debit', 'credit'];
  const invalidBalanceAccounts = await db.collection('accounts').countDocuments({ normalBalance: { $nin: validBalances } });
  assert(invalidBalanceAccounts === 0, 'all accounts have valid normalBalance', invalidBalanceAccounts);

  /* ── 19. Parent accounts exist for all children ── */
  const childAccounts = await db.collection('accounts').find({ parent: { $exists: true, $ne: null } }).toArray();
  const allIds = new Set((await db.collection('accounts').distinct('_id')).map(String));
  const orphanParents = childAccounts.filter((c: any) => !allIds.has(String(c.parent)));
  assert(orphanParents.length === 0, 'parent accounts exist for all children', orphanParents.length > 0 ? { count: orphanParents.length } : undefined);

  /* ── 20. No circular parent references ── */
  let circularFound = false;
  for (const acct of childAccounts) {
    const visited = new Set<string>();
    let currentParent = acct.parent;
    while (currentParent) {
      const pid = String(currentParent);
      if (visited.has(pid)) { circularFound = true; break; }
      visited.add(pid);
      const parentDoc = await db.collection('accounts').findOne({ _id: currentParent }, { projection: { parent: 1 } });
      currentParent = parentDoc?.parent || null;
    }
    if (circularFound) break;
  }
  assert(!circularFound, 'no circular parent references');

  /* ── 21. System accounts flagged correctly ── */
  const systemAccounts = await db.collection('accounts').find({ isSystemAccount: true }).toArray();
  const allActiveSystemIds = new Set((await db.collection('accounts').distinct('_id', { isSystemAccount: true })).map(String));
  /* System accounts should be active */
  const inactiveSystems = systemAccounts.filter((a: any) => !a.isActive);
  assert(inactiveSystems.length === 0, 'system accounts are all active', inactiveSystems.length);

  /* ── 22. Period dates are valid (start < end) ── */
  const invalidPeriods = await db.collection('accountingperiods').countDocuments({
    $expr: { $gte: ['$startDate', '$endDate'] },
  });
  assert(invalidPeriods === 0, 'period dates are valid (start < end)', invalidPeriods);

  /* ── 23. Journal entry dates are valid dates ── */
  const invalidDates = await db.collection('journalentries').countDocuments({
    $or: [
      { entryDate: { $type: 'string' } },
      { entryDate: null },
      { entryDate: { $exists: false } },
    ],
  });
  assert(invalidDates === 0, 'journal entry dates are valid Date objects', invalidDates);

  /* ── 24. No journal with status=posted and totalDebit ≠ totalCredit ── */
  const postedUnbalanced24 = await db.collection('journalentries').aggregate([
    { $match: { status: 'posted' } },
    { $addFields: { diff: { $abs: { $subtract: ['$totalDebit', '$totalCredit'] } } } },
    { $match: { diff: { $gt: 0.001 } } },
    { $count: 'n' },
  ]).toArray();
  assert((postedUnbalanced24[0]?.n || 0) === 0, 'no posted journal with totalDebit ≠ totalCredit', postedUnbalanced24[0]);

  /* ── 25. Accounting equation holds across all posted data ── */
  const fullAgg = await db.collection('journalentries').aggregate([
    { $match: { status: 'posted' } },
    { $unwind: '$lines' },
    {
      $lookup: {
        from: 'accounts',
        localField: 'lines.account',
        foreignField: '_id',
        as: 'accountDoc',
      },
    },
    { $unwind: '$accountDoc' },
    {
      $group: {
        _id: '$accountDoc.type',
        totalDebit: { $sum: '$lines.debit' },
        totalCredit: { $sum: '$lines.credit' },
      },
    },
  ]).toArray();

  const typeNet: Record<string, number> = {};
  for (const row of fullAgg) {
    if (row._id === 'asset' || row._id === 'expense') {
      typeNet[row._id] = row.totalDebit - row.totalCredit;
    } else {
      typeNet[row._id] = row.totalCredit - row.totalDebit;
    }
  }
  const assets = typeNet['asset'] || 0;
  const liabilities = typeNet['liability'] || 0;
  const equity = typeNet['equity'] || 0;
  const revenue = typeNet['revenue'] || 0;
  const expenses = typeNet['expense'] || 0;
  const netIncome = revenue - expenses;
  const eqDiff = Math.abs(assets - (liabilities + equity + netIncome));
  assert(eqDiff < 0.01, 'accounting equation holds (A = L + E + NI)', { assets, liabilities, equity, netIncome, diff: eqDiff });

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
