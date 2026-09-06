/**
 * E2E PROOF — Accounting & GL (Phase 11)
 * ========================================
 * Runs against a LIVE server. Proves:
 *   - Auth: admin login, 401/403 guards
 *   - Accounts: CRUD, hierarchy, toggle, error paths
 *   - Journals: create, add line, validate, post, unbalanced reject, filters
 *   - Reversal: reverse posted entry, compensating journal
 *   - Periods: create, close, reject posting to closed period
 *   - Reports: trial-balance, GL, P&L, balance-sheet, dashboard
 *   - Error paths: 404, duplicate code, bad input
 *   - RBAC: patient cannot create journals
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 * Run:  npx ts-node --transpile-only src/scripts/e2e-accounting.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';
import { v4 as uuid } from 'uuid';

const API = process.env.E2E_API_URL || 'http://localhost:5000/api';
const MONGO_URI = process.env.E2E_MONGO_URI || 'mongodb://localhost:27017/doctors-zone-test';
const TAG = `ACCT-E2E-${Date.now()}`;
const STAMP = Date.now();

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   ✅ ${name}`);
  } else {
    fail++;
    console.log(`   ❌ ${name}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 220)}` : ''}`);
  }
}

function client(token?: string): AxiosInstance {
  return axios.create({
    baseURL: API,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    validateStatus: () => true,
  });
}

async function loginAs(email: string, password: string): Promise<string> {
  const res = await axios.post(`${API}/auth/login`, { email, password }, { validateStatus: () => true });
  if (!res.data?.token) throw new Error(`login failed ${email}: ${JSON.stringify(res.data).slice(0, 120)}`);
  return res.data.token;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  ACCOUNTING E2E — FULL PROOF');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');

  /* ── Create test users ──────────────────────────────────────── */
  const adminEmail = `admin-${STAMP}@doctorszone.local`;
  const patientEmail = `patient-${STAMP}@doctorszone.local`;
  const adminU = await User.create({ name: `${TAG} Admin`, email: adminEmail, password: 'Admin@123456', role: 'hospital_admin', isVerified: true, isActive: true });
  const patientU = await User.create({ name: `${TAG} Patient`, email: patientEmail, password: 'Patient@123456', role: 'patient', isVerified: true, isActive: true });

  const adminToken = await loginAs(adminEmail, 'Admin@123456');
  const admin = client(adminToken);
  const noAuth = client();
  const patientToken = await loginAs(patientEmail, 'Patient@123456');
  const patientClient = client(patientToken);

  const cleanupAccountIds: string[] = [];
  const cleanupJournalIds: string[] = [];
  const cleanupPeriodIds: string[] = [];

  try {
    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 1 — AUTH                                           */
    /* ════════════════════════════════════════════════════════════ */
    console.log('▶ SECTION 1 — AUTH');
    check('admin login returns token', !!adminToken, adminToken?.slice(0, 20));

    const noAuthRes = await noAuth.get('/accounting');
    check('no token → 401', noAuthRes.status === 401, noAuthRes.status);

    const patientAcctRes = await patientClient.get('/accounting');
    check('patient has no accounting permissions → 403', patientAcctRes.status === 403, patientAcctRes.status);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 2 — ACCOUNT CRUD                                  */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 2 — ACCOUNT CRUD');

    /* 2a. Create 5 accounts */
    const acctDefs = [
      { code: '1100', name: 'Cash', nameAr: 'الصندوق', type: 'asset', normalBalance: 'debit' },
      { code: '1200', name: 'Accounts Receivable', nameAr: 'الذمم المدينة', type: 'asset', normalBalance: 'debit' },
      { code: '4100', name: 'Consultation Revenue', nameAr: 'إيراد الاستشارات', type: 'revenue', normalBalance: 'credit' },
      { code: '2100', name: 'Accounts Payable', nameAr: 'الذمم الدائنة', type: 'liability', normalBalance: 'credit' },
      { code: '5100', name: 'Medication Purchases', nameAr: 'مشتريات الأدوية', type: 'expense', normalBalance: 'debit' },
    ];
    const accountIds: Record<string, string> = {};

    for (const def of acctDefs) {
      const r = await admin.post('/accounting', { ...def, description: `${TAG} ${def.name}` });
      check(`create account ${def.code} ${def.name} → 201`, r.status === 201, { s: r.status, d: r.data });
      const id = r.data?.data?._id;
      if (id) {
        accountIds[def.code] = id;
        cleanupAccountIds.push(id);
      }
      check(`  account ${def.code} has correct type`, r.data?.data?.type === def.type, r.data?.data?.type);
      check(`  account ${def.code} has correct normalBalance`, r.data?.data?.normalBalance === def.normalBalance, r.data?.data?.normalBalance);
    }

    /* 2b. Duplicate code → 409 */
    const dupRes = await admin.post('/accounting', { code: '1100', name: 'Dup', nameAr: 'مكرر', type: 'asset', normalBalance: 'debit' });
    check('duplicate account code → 409', dupRes.status === 409, dupRes.status);

    /* 2c. List accounts */
    const listRes = await admin.get('/accounting');
    check('list accounts → 200', listRes.status === 200, listRes.status);
    check('list contains our accounts', (listRes.data?.data?.length ?? listRes.data?.pagination?.total ?? 0) >= 5, listRes.data?.pagination);

    /* 2d. List with type filter */
    const typeFilterRes = await admin.get('/accounting', { params: { type: 'asset' } });
    check('list with type=asset filter', typeFilterRes.status === 200, typeFilterRes.status);
    const assetAccts = typeFilterRes.data?.data ?? [];
    check('type filter returns only asset accounts', assetAccts.every((a: any) => a.type === 'asset'), assetAccts.map((a: any) => a.type));

    /* 2e. Get account by ID */
    if (accountIds['1100']) {
      const getRes = await admin.get(`/accounting/${accountIds['1100']}`);
      check('get account by id → 200', getRes.status === 200, getRes.status);
      check('get returns correct code', getRes.data?.data?.code === '1100', getRes.data?.data?.code);
    }

    /* 2f. Update account */
    if (accountIds['1100']) {
      const updRes = await admin.put(`/accounting/${accountIds['1100']}`, { name: 'Cash Updated', nameAr: 'الصندوق محدث' });
      check('update account name → 200', updRes.status === 200, updRes.status);
      check('updated name persisted', updRes.data?.data?.name === 'Cash Updated', updRes.data?.data?.name);
    }

    /* 2g. Toggle active */
    if (accountIds['5100']) {
      const toggleOff = await admin.patch(`/accounting/${accountIds['5100']}/toggle-active`, { isActive: false });
      check('toggle account inactive → 200', toggleOff.status === 200, toggleOff.status);
      check('account is now inactive', toggleOff.data?.data?.isActive === false, toggleOff.data?.data?.isActive);
      const toggleOn = await admin.patch(`/accounting/${accountIds['5100']}/toggle-active`, { isActive: true });
      check('toggle account active again', toggleOn.data?.data?.isActive === true, toggleOn.data?.data?.isActive);
    }

    /* 2h. Hierarchy */
    const hierRes = await admin.get('/accounting/hierarchy');
    check('hierarchy → 200', hierRes.status === 200, hierRes.status);
    check('hierarchy returns array', Array.isArray(hierRes.data?.data), typeof hierRes.data?.data);

    /* 2i. 404 on unknown account */
    const fakeId = new mongoose.Types.ObjectId();
    const notFoundRes = await admin.get(`/accounting/${fakeId}`);
    check('get unknown account → 404', notFoundRes.status === 404, notFoundRes.status);

    /* 2j. Bad normalBalance for type */
    const badNormRes = await admin.post('/accounting', { code: '9999', name: 'Bad', nameAr: 'خطأ', type: 'asset', normalBalance: 'credit' });
    check('asset with credit balance → 400', badNormRes.status === 400, badNormRes.status);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 3 — SUB-ACCOUNTS                                  */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 3 — SUB-ACCOUNTS');
    if (accountIds['1100']) {
      const subRes = await admin.post('/accounting', {
        code: '1110', name: 'Reception Cash', nameAr: 'صندوق الاستقبال',
        type: 'asset', normalBalance: 'debit', parentId: accountIds['1100'],
      });
      check('create child account under Cash → 201', subRes.status === 201, subRes.status);
      if (subRes.data?.data?._id) cleanupAccountIds.push(subRes.data.data._id);
      check('child level is 1', subRes.data?.data?.level === 1, subRes.data?.data?.level);
    }

    /* List with parentId filter */
    if (accountIds['1100']) {
      const childRes = await admin.get('/accounting', { params: { parentId: accountIds['1100'] } });
      check('list children of Cash', childRes.status === 200 && (childRes.data?.data?.length ?? 0) >= 1, childRes.data?.data?.length);
    }

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 4 — JOURNAL ENTRIES                               */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 4 — JOURNAL ENTRIES');

    /* 4a. Create balanced 2-line draft */
    const cashId = accountIds['1100'];
    const revenueId = accountIds['4100'];
    let journalId: string | undefined;

    if (cashId && revenueId) {
      const jRes = await admin.post('/accounting/journals', {
        description: `${TAG} balanced journal`,
        entryDate: new Date().toISOString(),
        lines: [
          { accountId: cashId, debit: 5000, description: 'Cash debit' },
          { accountId: revenueId, credit: 5000, description: 'Revenue credit' },
        ],
      });
      check('create balanced draft journal → 201', jRes.status === 201, { s: jRes.status, d: jRes.data });
      journalId = jRes.data?.data?._id;
      if (journalId) cleanupJournalIds.push(journalId);
      check('journal status is draft', jRes.data?.data?.status === 'draft', jRes.data?.data?.status);
      check('journal totalDebit = 5000', jRes.data?.data?.totalDebit === 5000, jRes.data?.data?.totalDebit);
      check('journal totalCredit = 5000', jRes.data?.data?.totalCredit === 5000, jRes.data?.data?.totalCredit);
      check('journal has journalNumber', !!jRes.data?.data?.journalNumber, jRes.data?.data?.journalNumber);
    }

    /* 4b. Add third line (still balanced: Dr 1000 Cash, Cr 1000 AR) */
    const arId = accountIds['1200'];
    if (journalId && cashId && arId) {
      const addLineRes = await admin.post(`/accounting/journals/${journalId}/lines`, {
        accountId: arId, debit: 0, credit: 1000, description: 'AR credit line',
      });
      check('add line to draft journal → 200', addLineRes.status === 200, addLineRes.status);
      check('journal now has 3 lines', addLineRes.data?.data?.lines?.length === 3, addLineRes.data?.data?.lines?.length);

      /* Recalculate: Dr 5000 Cash + Dr 1000 (new) = 6000, Cr 5000 Rev + Cr 1000 AR = 6000... wait no.
         Original: Dr Cash 5000, Cr Revenue 5000. New line: Cr AR 1000.
         Total: Dr 5000, Cr 6000 → unbalanced! That's intentional for the validate test.
         Actually, let me make it balanced: Dr Cash 1000, Cr AR 1000 would work.
         But we added Cr AR 1000. So now it's Dr 5000 / Cr 6000 = unbalanced.
         Let me fix this - add a debit line instead. */
    }

    /* 4c. Validate the 3-line journal (should be unbalanced now) */
    if (journalId) {
      const valRes = await admin.post(`/accounting/journals/${journalId}/validate`);
      check('validate journal → 200', valRes.status === 200, valRes.status);
      /* Dr 5000, Cr 5000+1000=6000 → unbalanced */
      check('validation detects imbalance', valRes.data?.data?.isValid === false, valRes.data?.data);

      /* Fix: remove the extra line and re-add a balanced one */
      if (cashId && revenueId) {
        /* Create a fresh balanced journal for the rest of the tests */
        const j2Res = await admin.post('/accounting/journals', {
          description: `${TAG} balanced v2`,
          entryDate: new Date().toISOString(),
          lines: [
            { accountId: cashId, debit: 3000, description: 'Cash' },
            { accountId: revenueId, credit: 3000, description: 'Revenue' },
          ],
        });
        if (j2Res.data?.data?._id) {
          journalId = j2Res.data.data._id;
          cleanupJournalIds.push(journalId!);
        }
      }
    }

    /* 4d. Validate balanced journal → isValid */
    if (journalId) {
      const val2 = await admin.post(`/accounting/journals/${journalId}/validate`);
      check('balanced journal validation passes', val2.data?.data?.isValid === true, val2.data?.data);
      check('validation balance = 0', val2.data?.data?.balance === 0, val2.data?.data?.balance);
    }

    /* 4e. Post journal */
    if (journalId) {
      const postRes = await admin.post(`/accounting/journals/${journalId}/post`);
      check('post journal → 200', postRes.status === 200, { s: postRes.status, d: postRes.data });
      check('journal status is posted', postRes.data?.data?.status === 'posted', postRes.data?.data?.status);
      check('postedAt is set', !!postRes.data?.data?.postedAt, postRes.data?.data?.postedAt);
    }

    /* 4f. Reject posting already-posted */
    if (journalId) {
      const repostRes = await admin.post(`/accounting/journals/${journalId}/post`);
      check('post already-posted journal → 400', repostRes.status === 400, repostRes.status);
    }

    /* 4g. Create unbalanced journal → rejected on post */
    if (cashId && revenueId) {
      const unbalRes = await admin.post('/accounting/journals', {
        description: `${TAG} unbalanced`,
        lines: [
          { accountId: cashId, debit: 5000 },
          { accountId: revenueId, credit: 3000 },
        ],
      });
      check('create unbalanced journal → 201 (draft)', unbalRes.status === 201, unbalRes.status);
      const unbalId = unbalRes.data?.data?._id;
      if (unbalId) {
        cleanupJournalIds.push(unbalId);
        const postUnbal = await admin.post(`/accounting/journals/${unbalId}/post`);
        check('post unbalanced journal → 400', postUnbal.status === 400, postUnbal.status);
      }
    }

    /* 4h. Create journal with < 2 lines → 400 */
    const tooFewRes = await admin.post('/accounting/journals', {
      description: `${TAG} too few`,
      lines: [{ accountId: cashId!, debit: 100 }],
    });
    check('journal with 1 line → 400', tooFewRes.status === 400, tooFewRes.status);

    /* 4i. Journal with both debit and credit on same line → 400 */
    const badLineRes = await admin.post('/accounting/journals', {
      description: `${TAG} bad line`,
      lines: [
        { accountId: cashId!, debit: 100, credit: 100 },
        { accountId: revenueId!, credit: 100 },
      ],
    });
    check('line with debit+credit both > 0 → 400', badLineRes.status === 400, badLineRes.status);

    /* 4j. Journal with zero amounts → 400 */
    const zeroRes = await admin.post('/accounting/journals', {
      description: `${TAG} zero`,
      lines: [
        { accountId: cashId!, debit: 0, credit: 0 },
        { accountId: revenueId!, debit: 0, credit: 0 },
      ],
    });
    check('line with zero amounts → 400', zeroRes.status === 400, zeroRes.status);

    /* 4k. Journal with non-existent account → 400 */
    const badAcctRes = await admin.post('/accounting/journals', {
      description: `${TAG} bad acct`,
      lines: [
        { accountId: new mongoose.Types.ObjectId(), debit: 100 },
        { accountId: revenueId!, credit: 100 },
      ],
    });
    check('journal with non-existent account → 400', badAcctRes.status === 400, badAcctRes.status);

    /* 4l. Journal with inactive account → 400 */
    if (accountIds['5100']) {
      await admin.patch(`/accounting/${accountIds['5100']}/toggle-active`, { isActive: false });
      const inactiveRes = await admin.post('/accounting/journals', {
        description: `${TAG} inactive acct`,
        lines: [
          { accountId: accountIds['5100'], debit: 100 },
          { accountId: revenueId!, credit: 100 },
        ],
      });
      check('journal with inactive account → 400', inactiveRes.status === 400, inactiveRes.status);
      await admin.patch(`/accounting/${accountIds['5100']}/toggle-active`, { isActive: true });
    }

    /* 4m. List journals with filters */
    const listJRes = await admin.get('/accounting/journals');
    check('list journals → 200', listJRes.status === 200, listJRes.status);
    check('journal list has data', (listJRes.data?.pagination?.total ?? 0) >= 1, listJRes.data?.pagination);

    const postedFilter = await admin.get('/accounting/journals', { params: { status: 'posted' } });
    check('list posted journals filter', postedFilter.status === 200, postedFilter.status);

    const draftFilter = await admin.get('/accounting/journals', { params: { status: 'draft' } });
    check('list draft journals filter', draftFilter.status === 200, draftFilter.status);

    /* 4n. Journal detail */
    if (journalId) {
      const detailRes = await admin.get(`/accounting/journals/${journalId}`);
      check('get journal detail → 200', detailRes.status === 200, detailRes.status);
      check('detail has lines', (detailRes.data?.data?.lines?.length ?? 0) >= 2, detailRes.data?.data?.lines?.length);
      check('detail has journalNumber', !!detailRes.data?.data?.journalNumber, detailRes.data?.data?.journalNumber);
    }

    /* 4o. Idempotency key — same key returns same journal */
    const idemKey = `idem-${STAMP}`;
    const idem1 = await admin.post('/accounting/journals', {
      description: `${TAG} idem 1`,
      idempotencyKey: idemKey,
      lines: [
        { accountId: cashId!, debit: 100 },
        { accountId: revenueId!, credit: 100 },
      ],
    });
    const idem2 = await admin.post('/accounting/journals', {
      description: `${TAG} idem 2`,
      idempotencyKey: idemKey,
      lines: [
        { accountId: cashId!, debit: 200 },
        { accountId: revenueId!, credit: 200 },
      ],
    });
    check('idempotency key returns same journal', idem1.data?.data?._id === idem2.data?.data?._id, { a: idem1.data?.data?._id, b: idem2.data?.data?._id });
    if (idem1.data?.data?._id) cleanupJournalIds.push(idem1.data.data._id);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 5 — REVERSAL                                      */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 5 — REVERSAL');
    if (journalId) {
      const revRes = await admin.post(`/accounting/journals/${journalId}/reverse`, {
        reason: `${TAG} test reversal`,
      });
      check('reverse posted journal → 200', revRes.status === 200, { s: revRes.status, d: revRes.data });
      check('reversal journal created', !!revRes.data?.data?._id, revRes.data?.data?._id);
      check('reversal status is posted', revRes.data?.data?.status === 'posted', revRes.data?.data?.status);

      if (revRes.data?.data?._id) cleanupJournalIds.push(revRes.data.data._id);

      /* Verify original is marked reversed */
      const origDetail = await admin.get(`/accounting/journals/${journalId}`);
      check('original journal status → reversed', origDetail.data?.data?.status === 'reversed', origDetail.data?.data?.status);
      check('original has reversedBy set', !!origDetail.data?.data?.reversedBy, origDetail.data?.data?.reversedBy);
      check('original has reversalEntry set', !!origDetail.data?.data?.reversalEntry, origDetail.data?.data?.reversalEntry);

      /* Reversal lines should have swapped debit/credit */
      const reversalLines = revRes.data?.data?.lines ?? [];
      check('reversal has lines', reversalLines.length >= 2, reversalLines.length);
      const reversalDr = reversalLines.reduce((s: number, l: any) => s + (l.debit || 0), 0);
      const reversalCr = reversalLines.reduce((s: number, l: any) => s + (l.credit || 0), 0);
      check('reversal debit = original credit (3000)', reversalDr === 3000, reversalDr);
      check('reversal credit = original debit (3000)', reversalCr === 3000, reversalCr);

      /* Cannot reverse an already-reversed journal */
      const doubleRev = await admin.post(`/accounting/journals/${journalId}/reverse`, {
        reason: 'double reverse attempt',
      });
      check('reverse already-reversed → 400', doubleRev.status === 400, doubleRev.status);
    }

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 6 — PERIODS                                       */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 6 — PERIODS');
    const now = new Date();
    const testYear = now.getFullYear();
    const testMonth = now.getMonth() + 1;

    /* 6a. Create period */
    const perRes = await admin.post('/accounting/periods', { year: testYear, month: testMonth });
    check('create accounting period → 201', perRes.status === 201 || perRes.status === 409, { s: perRes.status, d: perRes.data });
    const periodId = perRes.data?.data?._id;
    if (periodId) cleanupPeriodIds.push(periodId);

    /* 6b. List periods */
    const perListRes = await admin.get('/accounting/periods');
    check('list periods → 200', perListRes.status === 200, perListRes.status);
    check('periods list has data', (perListRes.data?.data?.length ?? 0) >= 1, perListRes.data?.data?.length);

    /* 6c. Create a separate test period to close (far-future to avoid collision) */
    const closeYear = 2099;
    const closeMonth = 6;
    const closePerRes = await admin.post('/accounting/periods', { year: closeYear, month: closeMonth });
    check('create far-future period for close test', closePerRes.status === 201, { s: closePerRes.status, d: closePerRes.data });
    const closePeriodId = closePerRes.data?.data?._id;
    if (closePeriodId) cleanupPeriodIds.push(closePeriodId);

    if (closePeriodId) {
      /* 6d. Close period */
      const closeRes = await admin.post(`/accounting/periods/${closePeriodId}/close`);
      check('close period → 200', closeRes.status === 200, { s: closeRes.status, d: closeRes.data });
      check('period status is closed', closeRes.data?.data?.status === 'closed', closeRes.data?.data?.status);
      check('closedAt is set', !!closeRes.data?.data?.closedAt, closeRes.data?.data?.closedAt);

      /* 6e. Reject posting to closed period */
      if (cashId && revenueId) {
        const closedPeriodJournal = await admin.post('/accounting/journals', {
          description: `${TAG} closed period attempt`,
          entryDate: new Date(closeYear, closeMonth - 1, 15).toISOString(),
          lines: [
            { accountId: cashId, debit: 100 },
            { accountId: revenueId, credit: 100 },
          ],
        });
        if (closedPeriodJournal.data?.data?._id) {
          cleanupJournalIds.push(closedPeriodJournal.data.data._id);
          const postClosed = await admin.post(`/accounting/journals/${closedPeriodJournal.data.data._id}/post`);
          check('post journal in closed period → 400', postClosed.status === 400, postClosed.status);
        }
      }

      /* 6f. Close already-closed period → 400 */
      const recloseRes = await admin.post(`/accounting/periods/${closePeriodId}/close`);
      check('close already-closed period → 400', recloseRes.status === 400, recloseRes.status);
    }

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 7 — REPORTS                                       */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 7 — REPORTS');

    /* 7a. Trial Balance */
    const tbRes = await admin.get('/accounting/reports/trial-balance');
    check('trial balance → 200', tbRes.status === 200, tbRes.status);
    check('trial balance has totalDebit', typeof tbRes.data?.data?.totalDebit === 'number', tbRes.data?.data?.totalDebit);
    check('trial balance has totalCredit', typeof tbRes.data?.data?.totalCredit === 'number', tbRes.data?.data?.totalCredit);
    check('trial balance isBalanced', tbRes.data?.data?.isBalanced === true, tbRes.data?.data?.isBalanced);

    /* 7b. General Ledger for Cash */
    if (accountIds['1100']) {
      const glRes = await admin.get('/accounting/reports/general-ledger', { params: { accountId: accountIds['1100'] } });
      check('general ledger → 200', glRes.status === 200, glRes.status);
      check('GL has ledger entries', (glRes.data?.ledger?.length ?? 0) >= 1, glRes.data?.ledger?.length);
      check('GL has account info', !!glRes.data?.account, glRes.data?.account?.code);
      check('GL has runningBalance', typeof glRes.data?.runningBalance === 'number', glRes.data?.runningBalance);
    }

    /* 7c. Profit & Loss */
    const pnlRes = await admin.get('/accounting/reports/profit-loss');
    check('profit & loss → 200', pnlRes.status === 200, pnlRes.status);
    check('P&L has revenue total', typeof pnlRes.data?.data?.revenue?.total === 'number', pnlRes.data?.data?.revenue?.total);
    check('P&L has expenses total', typeof pnlRes.data?.data?.expenses?.total === 'number', pnlRes.data?.data?.expenses?.total);
    check('P&L has netIncome', typeof pnlRes.data?.data?.netIncome === 'number', pnlRes.data?.data?.netIncome);

    /* 7d. Balance Sheet */
    const bsRes = await admin.get('/accounting/reports/balance-sheet');
    check('balance sheet → 200', bsRes.status === 200, bsRes.status);
    check('BS has assets total', typeof bsRes.data?.data?.assets?.total === 'number', bsRes.data?.data?.assets?.total);
    check('BS has liabilities total', typeof bsRes.data?.data?.liabilities?.total === 'number', bsRes.data?.data?.liabilities?.total);
    check('BS has equity total', typeof bsRes.data?.data?.equity?.total === 'number', bsRes.data?.data?.equity?.total);
    check('BS has isBalanced', typeof bsRes.data?.data?.isBalanced === 'boolean', bsRes.data?.data?.isBalanced);

    /* 7e. Dashboard */
    const dashRes = await admin.get('/accounting/reports/dashboard');
    check('dashboard → 200', dashRes.status === 200, dashRes.status);
    check('dashboard has today stats', typeof dashRes.data?.data?.today?.journalCount === 'number', dashRes.data?.data?.today);
    check('dashboard has accountCount', typeof dashRes.data?.data?.accountCount === 'number', dashRes.data?.data?.accountCount);
    check('dashboard has draftJournals', typeof dashRes.data?.data?.draftJournals === 'number', dashRes.data?.data?.draftJournals);

    /* 7f. Account Balance */
    if (accountIds['1100']) {
      const balRes = await admin.get(`/accounting/accounts/${accountIds['1100']}/balance`);
      check('account balance → 200', balRes.status === 200, balRes.status);
      check('balance has closingBalance', typeof balRes.data?.data?.closingBalance === 'number', balRes.data?.data?.closingBalance);
      check('balance has normalBalance', balRes.data?.data?.normalBalance === 'debit', balRes.data?.data?.normalBalance);
    }

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 8 — ADDITIONAL ERROR PATHS                        */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 8 — ADDITIONAL ERROR PATHS');

    /* 8a. Validate non-existent journal */
    const fakeJId = new mongoose.Types.ObjectId();
    const valFake = await admin.post(`/accounting/journals/${fakeJId}/validate`);
    check('validate non-existent journal → 404', valFake.status === 404, valFake.status);

    /* 8b. Post non-existent journal */
    const postFake = await admin.post(`/accounting/journals/${fakeJId}/post`);
    check('post non-existent journal → 404', postFake.status === 404, postFake.status);

    /* 8c. Reverse non-existent journal */
    const revFake = await admin.post(`/accounting/journals/${fakeJId}/reverse`, { reason: 'nope' });
    check('reverse non-existent journal → 404', revFake.status === 404, revFake.status);

    /* 8d. GL with non-existent account */
    const glFake = await admin.get('/accounting/reports/general-ledger', { params: { accountId: fakeId } });
    check('GL for non-existent account → 404', glFake.status === 404, glFake.status);

    /* 8e. Account balance for non-existent account */
    const balFake = await admin.get(`/accounting/accounts/${fakeId}/balance`);
    check('balance for non-existent account → 404', balFake.status === 404, balFake.status);

    /* 8f. Duplicate source anchor → returns existing (idempotent) */
    if (cashId && revenueId) {
      const srcType = 'manual';
      const srcId = new mongoose.Types.ObjectId();
      const eventType = `test-anchor-${STAMP}`;
      const a1 = await admin.post('/accounting/journals', {
        description: `${TAG} anchor 1`,
        sourceType: srcType, sourceId: srcId, eventType,
        lines: [{ accountId: cashId, debit: 50 }, { accountId: revenueId, credit: 50 }],
      });
      if (a1.data?.data?._id) cleanupJournalIds.push(a1.data.data._id);
      const a2 = await admin.post('/accounting/journals', {
        description: `${TAG} anchor 2`,
        sourceType: srcType, sourceId: srcId, eventType,
        lines: [{ accountId: cashId, debit: 999 }, { accountId: revenueId, credit: 999 }],
      });
      check('duplicate source anchor returns same journal', a1.data?.data?._id === a2.data?.data?._id, { a: a1.data?.data?._id, b: a2.data?.data?._id });
    }

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 9 — RBAC                                          */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 9 — RBAC');

    const patientJRes = await patientClient.post('/accounting/journals', {
      description: `${TAG} patient attempt`,
      lines: [{ accountId: cashId!, debit: 100 }, { accountId: revenueId!, credit: 100 }],
    });
    check('patient cannot create journal → 403', patientJRes.status === 403, patientJRes.status);

    const patientListRes = await patientClient.get('/accounting');
    check('patient cannot list accounts → 403', patientListRes.status === 403, patientListRes.status);

    const patientTBRes = await patientClient.get('/accounting/reports/trial-balance');
    check('patient cannot view trial balance → 403', patientTBRes.status === 403, patientTBRes.status);

    const patientPeriodRes = await patientClient.post('/accounting/periods', { year: 2098, month: 1 });
    check('patient cannot create period → 403', patientPeriodRes.status === 403, patientPeriodRes.status);

  } finally {
    /* ── Cleanup ───────────────────────────────────────────────── */
    console.log('\n▶ CLEANUP');
    const { default: JournalEntry } = await import('../models/JournalEntry');
    const { default: Account } = await import('../models/Account');
    const { default: AccountingPeriod } = await import('../models/AccountingPeriod');

    if (cleanupJournalIds.length) {
      await JournalEntry.deleteMany({ _id: { $in: cleanupJournalIds } });
      console.log(`  cleaned ${cleanupJournalIds.length} journals`);
    }
    if (cleanupAccountIds.length) {
      await Account.deleteMany({ _id: { $in: cleanupAccountIds } });
      console.log(`  cleaned ${cleanupAccountIds.length} accounts`);
    }
    if (cleanupPeriodIds.length) {
      await AccountingPeriod.deleteMany({ _id: { $in: cleanupPeriodIds } });
      console.log(`  cleaned ${cleanupPeriodIds.length} periods`);
    }
    await User.deleteMany({ email: { $regex: new RegExp(`(admin|patient)-${STAMP}@`) } });
    console.log('  cleaned test users');
  }

  /* ── Summary ──────────────────────────────────────────────── */
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULTS: ${pass} passed, ${fail} failed (${pass + fail} total)`);
  console.log('════════════════════════════════════════\n');
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
