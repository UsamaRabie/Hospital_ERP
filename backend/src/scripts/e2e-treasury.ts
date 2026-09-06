/**
 * E2E PROOF — Treasury, Expenses & Supplier Settlements (Phase 12)
 * =================================================================
 * Runs against a LIVE server. Proves:
 *   - Auth: admin login, 401/403 guards, multi-role tokens
 *   - Cash Drawers: CRUD, duplicate guard, pagination
 *   - Cashier Sessions: open, close, reconcile, duplicate guard, error paths
 *   - Cash Movements: record, idempotency, reverse, guard on closed session
 *   - Treasury Accounts: CRUD, duplicate guard
 *   - Treasury Transfers: create, approve, complete, cancel, same-account guard
 *   - Daily Close: create, close, review, duplicate guard
 *   - Dashboard: returns data, branch filter
 *   - Expenses: full workflow (create → submit → approve → pay → reverse)
 *   - Supplier Settlements: full workflow via MongoDB-created supplier
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 * Run:  npx ts-node --transpile-only src/scripts/e2e-treasury.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import axios, { AxiosInstance } from 'axios';
import mongoose from 'mongoose';

const API = process.env.E2E_API_URL || 'http://localhost:5000/api';
const MONGO_URI = process.env.E2E_MONGO_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `TRSY-E2E-${Date.now()}`;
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
  console.log('  TREASURY E2E — FULL PROOF');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const { default: User } = await import('../models/User');
  const { default: Account } = await import('../models/Account');
  const { default: Supplier } = await import('../models/Supplier');

  /* ── Create test users ──────────────────────────────────────── */
  const adminEmail = `admin-${STAMP}@doctorszone.local`;
  const accountantEmail = `accountant-${STAMP}@doctorszone.local`;
  const cashierEmail = `cashier-${STAMP}@doctorszone.local`;
  const patientEmail = `patient-${STAMP}@doctorszone.local`;

  const adminU = await User.create({ name: `${TAG} Admin`, email: adminEmail, password: 'Admin@123456', role: 'hospital_admin', isVerified: true, isActive: true });
  const accountantU = await User.create({ name: `${TAG} Accountant`, email: accountantEmail, password: 'Accountant@123456', role: 'accountant', isVerified: true, isActive: true });
  const cashierU = await User.create({ name: `${TAG} Cashier`, email: cashierEmail, password: 'Cashier@123456', role: 'cashier', isVerified: true, isActive: true });
  const patientU = await User.create({ name: `${TAG} Patient`, email: patientEmail, password: 'Patient@123456', role: 'patient', isVerified: true, isActive: true });

  /* ── Login all users ────────────────────────────────────────── */
  const noAuth = client();
  const patientToken = await loginAs(patientEmail, 'Patient@123456');
  const patientClient = client(patientToken);
  const adminToken = await loginAs(adminEmail, 'Admin@123456');
  const admin = client(adminToken);
  const accountantToken = await loginAs(accountantEmail, 'Accountant@123456');
  const accountant = client(accountantToken);
  const cashierToken = await loginAs(cashierEmail, 'Cashier@123456');
  const cashierClient = client(cashierToken);

  const cleanupDrawerIds: string[] = [];
  const cleanupSessionIds: string[] = [];
  const cleanupMovementIds: string[] = [];
  const cleanupAccountIds: string[] = [];
  const cleanupGlAccountIds: string[] = [];
  const cleanupTransferIds: string[] = [];
  const cleanupDailyCloseIds: string[] = [];
  const cleanupExpenseIds: string[] = [];
  const cleanupSettlementIds: string[] = [];

  try {
    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 1 — AUTH (5 checks)                                 */
    /* ════════════════════════════════════════════════════════════ */
    console.log('▶ SECTION 1 — AUTH');

    const noTokenRes = await noAuth.get('/treasury/drawers');
    check('1. GET /treasury/drawers without token → 401', noTokenRes.status === 401, noTokenRes.status);

    const patientDrawerRes = await patientClient.get('/treasury/drawers');
    check('2. GET /treasury/drawers with patient token → 403', patientDrawerRes.status === 403, patientDrawerRes.status);

    check('3. login as admin → get token', !!adminToken, adminToken?.slice(0, 20));
    check('4. login as accountant → get token', !!accountantToken, accountantToken?.slice(0, 20));
    check('5. login as cashier → get token', !!cashierToken, cashierToken?.slice(0, 20));

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 2 — CASH DRAWER CRUD (8 checks)                    */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 2 — CASH DRAWER CRUD');

    const drawerRes = await admin.post('/treasury/drawers', {
      drawerNumber: 'DRW-E2E-001',
      drawerName: `${TAG} Drawer`,
    });
    check('6. POST /treasury/drawers → create drawer', drawerRes.status === 201, { s: drawerRes.status, d: drawerRes.data });
    const drawerId = drawerRes.data?.data?._id;
    if (drawerId) cleanupDrawerIds.push(drawerId);
    check('   drawer has correct number', drawerRes.data?.data?.drawerNumber === 'DRW-E2E-001', drawerRes.data?.data?.drawerNumber);

    const listDrawers = await admin.get('/treasury/drawers');
    check('7. GET /treasury/drawers → list includes drawer', listDrawers.status === 200 && (listDrawers.data?.drawers?.some((d: any) => d._id === drawerId) ?? false), { s: listDrawers.status, count: listDrawers.data?.drawers?.length });

    const getDrawer = await admin.get(`/treasury/drawers/${drawerId}`);
    check('8. GET /treasury/drawers/:id → get single', getDrawer.status === 200 && getDrawer.data?.data?._id === drawerId, getDrawer.status);

    const updDrawer = await admin.put(`/treasury/drawers/${drawerId}`, { drawerName: `${TAG} Drawer Updated` });
    check('9. PUT /treasury/drawers/:id → update name', updDrawer.status === 200 && updDrawer.data?.data?.drawerName === `${TAG} Drawer Updated`, updDrawer.data?.data?.drawerName);

    const dupDrawer = await admin.post('/treasury/drawers', { drawerNumber: 'DRW-E2E-001', drawerName: 'Dup' });
    check('10. POST duplicate drawer → 409', dupDrawer.status === 409, dupDrawer.status);

    const invalidDrawer = await admin.get(`/treasury/drawers/${new mongoose.Types.ObjectId()}`);
    check('11. GET /treasury/drawers/:invalidId → 404', invalidDrawer.status === 404, invalidDrawer.status);

    const patientCreateDrawer = await patientClient.post('/treasury/drawers', { drawerNumber: 'DRW-X', drawerName: 'X' });
    check('12. POST drawer with patient token → 403', patientCreateDrawer.status === 403, patientCreateDrawer.status);

    const pagDrawers = await admin.get('/treasury/drawers', { params: { page: 1, limit: 1 } });
    check('13. GET /treasury/drawers → pagination works', pagDrawers.status === 200 && pagDrawers.data?.pagination?.limit === 1, pagDrawers.data?.pagination);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 3 — CASHIER SESSIONS (8 checks)                    */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 3 — CASHIER SESSIONS');

    const openSessionRes = await admin.post('/treasury/sessions/open', {
      drawerId,
      openingBalance: 5000,
    });
    check('14. POST /treasury/sessions/open → open session', openSessionRes.status === 201, { s: openSessionRes.status, d: openSessionRes.data });
    const sessionId = openSessionRes.data?.data?._id;
    if (sessionId) cleanupSessionIds.push(sessionId);
    check('   session has opening balance 5000', openSessionRes.data?.data?.openingBalance === 5000, openSessionRes.data?.data?.openingBalance);

    const listSessions = await admin.get('/treasury/sessions');
    check('15. GET /treasury/sessions → list sessions', listSessions.status === 200 && (listSessions.data?.sessions?.length ?? 0) >= 1, { s: listSessions.status, count: listSessions.data?.sessions?.length });

    const dupSession = await admin.post('/treasury/sessions/open', { drawerId, openingBalance: 1000 });
    check('16. POST duplicate open session → 409', dupSession.status === 409, dupSession.status);

    const getSession = await admin.get(`/treasury/sessions/${sessionId}`);
    check('17. GET /treasury/sessions/:id → get session', getSession.status === 200 && getSession.data?.data?._id === sessionId, getSession.status);

    /* ── We'll do movement tests first, then close the session ── */
    /* (Movements require an open session)                         */

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 4 — CASH MOVEMENTS (8 checks)                      */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 4 — CASH MOVEMENTS');

    const movementRes = await admin.post('/treasury/movements', {
      movementType: 'collection',
      drawerId,
      sessionId,
      amount: 500,
      description: `${TAG} collection`,
    });
    check('22. POST /treasury/movements → record collection', movementRes.status === 201, { s: movementRes.status, d: movementRes.data });
    const movementId = movementRes.data?.data?._id;
    if (movementId) cleanupMovementIds.push(movementId);
    check('   movement has correct amount', movementRes.data?.data?.amount === 500, movementRes.data?.data?.amount);

    const idemKey = `idem-${STAMP}`;
    const idem1 = await admin.post('/treasury/movements', {
      movementType: 'collection',
      drawerId,
      sessionId,
      amount: 250,
      idempotencyKey: idemKey,
    });
    const idem2 = await admin.post('/treasury/movements', {
      movementType: 'collection',
      drawerId,
      sessionId,
      amount: 999,
      idempotencyKey: idemKey,
    });
    check('23. POST with idempotency key → same result', idem1.data?.data?._id === idem2.data?.data?._id, { a: idem1.data?.data?._id, b: idem2.data?.data?._id });
    if (idem1.data?.data?._id) cleanupMovementIds.push(idem1.data.data._id);

    const listMovements = await admin.get('/treasury/movements');
    check('24. GET /treasury/movements → list movements', listMovements.status === 200 && (listMovements.data?.movements?.length ?? 0) >= 1, { s: listMovements.status, count: listMovements.data?.movements?.length });

    if (movementId) {
      const getMovement = await admin.get(`/treasury/movements/${movementId}`);
      check('25. GET /treasury/movements/:id → get single', getMovement.status === 200 && getMovement.data?.data?._id === movementId, getMovement.status);
    }

    if (movementId) {
      const reverseRes = await admin.post(`/treasury/movements/${movementId}/reverse`, { reason: `${TAG} test reversal` });
      check('26. POST /movements/:id/reverse → reverse', reverseRes.status === 200, { s: reverseRes.status, d: reverseRes.data });
    }

    const invalidTypeMovement = await admin.post('/treasury/movements', {
      movementType: 'invalid_type',
      drawerId,
      sessionId,
      amount: 100,
    });
    check('28. POST movement with invalid type → 400', invalidTypeMovement.status === 400, invalidTypeMovement.status);

    const invalidMovement = await admin.get(`/treasury/movements/${new mongoose.Types.ObjectId()}`);
    check('29. GET /treasury/movements/:invalidId → 404', invalidMovement.status === 404, invalidMovement.status);

    /* ── Now close the session and test guard ─────────────────── */
    const closeSessionRes = await admin.put(`/treasury/sessions/${sessionId}/close`, {
      actualClosingBalance: 5750,
    });
    check('18. PUT /treasury/sessions/:id/close → close session', closeSessionRes.status === 200 && closeSessionRes.data?.data?.status === 'closed', { s: closeSessionRes.status, d: closeSessionRes.data?.data?.status });
    check('   session has actualClosingBalance', closeSessionRes.data?.data?.actualClosingBalance === 5750, closeSessionRes.data?.data?.actualClosingBalance);

    const reconcileRes = await admin.put(`/treasury/sessions/${sessionId}/reconcile`, {});
    check('19. PUT /treasury/sessions/:id/reconcile → reconcile', reconcileRes.status === 200 && reconcileRes.data?.data?.status === 'reconciled', { s: reconcileRes.status, d: reconcileRes.data?.data?.status });

    const closeAgainRes = await admin.put(`/treasury/sessions/${sessionId}/close`, { actualClosingBalance: 5000 });
    check('20. PUT close already-closed → 400', closeAgainRes.status === 400, closeAgainRes.status);

    const invalidSessionClose = await admin.put(`/treasury/sessions/${new mongoose.Types.ObjectId()}/close`, { actualClosingBalance: 0 });
    check('21. PUT /sessions/:invalidId/close → 404', invalidSessionClose.status === 404, invalidSessionClose.status);

    const movementOnClosed = await admin.post('/treasury/movements', {
      movementType: 'collection',
      drawerId,
      sessionId,
      amount: 100,
    });
    check('27. POST movement on closed session → 400', movementOnClosed.status === 400, movementOnClosed.status);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 5 — TREASURY ACCOUNTS (6 checks)                   */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 5 — TREASURY ACCOUNTS');

    /* Create GL accounts needed for treasury accounts */
    const glBankRes = await admin.post('/accounting', {
      code: `1310`,
      name: `${TAG} Treasury GL Bank`,
      nameAr: 'حساب الخزنة البنكي',
      type: 'asset',
      normalBalance: 'debit',
    });
    const glBankId = glBankRes.data?.data?._id;
    if (glBankId) cleanupGlAccountIds.push(glBankId);

    const glVaultRes = await admin.post('/accounting', {
      code: `1320`,
      name: `${TAG} Treasury GL Vault`,
      nameAr: 'حساب الخزنة النقدي',
      type: 'asset',
      normalBalance: 'debit',
    });
    const glVaultId = glVaultRes.data?.data?._id;
    if (glVaultId) cleanupGlAccountIds.push(glVaultId);

    const ta1Res = await admin.post('/treasury/accounts', {
      accountNumber: 'TA-E2E-001',
      accountName: `${TAG} Bank Account`,
      type: 'bank',
      glAccountId: glBankId,
    });
    check('30. POST /treasury/accounts → create bank account', ta1Res.status === 201, { s: ta1Res.status, d: ta1Res.data });
    const ta1Id = ta1Res.data?.data?._id;
    if (ta1Id) cleanupAccountIds.push(ta1Id);

    const ta2Res = await admin.post('/treasury/accounts', {
      accountNumber: 'TA-E2E-002',
      accountName: `${TAG} Cash Vault`,
      type: 'cash_vault',
      glAccountId: glVaultId,
    });
    check('31. POST /treasury/accounts → create cash vault', ta2Res.status === 201, { s: ta2Res.status, d: ta2Res.data });
    const ta2Id = ta2Res.data?.data?._id;
    if (ta2Id) cleanupAccountIds.push(ta2Id);

    const listAccounts = await admin.get('/treasury/accounts');
    check('32. GET /treasury/accounts → list all', listAccounts.status === 200 && (listAccounts.data?.data?.length ?? 0) >= 2, { s: listAccounts.status, count: listAccounts.data?.data?.length });

    if (ta1Id) {
      const getAccount = await admin.get(`/treasury/accounts/${ta1Id}`);
      check('33. GET /treasury/accounts/:id → get single', getAccount.status === 200 && getAccount.data?.data?._id === ta1Id, getAccount.status);
    }

    if (ta1Id) {
      const updAccount = await admin.put(`/treasury/accounts/${ta1Id}`, { accountName: `${TAG} Bank Updated` });
      check('34. PUT /treasury/accounts/:id → update name', updAccount.status === 200 && updAccount.data?.data?.accountName === `${TAG} Bank Updated`, updAccount.data?.data?.accountName);
    }

    const dupAccount = await admin.post('/treasury/accounts', {
      accountNumber: 'TA-E2E-001',
      accountName: 'Dup',
      type: 'bank',
      glAccountId: glBankId,
    });
    check('35. POST duplicate treasury account → 409', dupAccount.status === 409, dupAccount.status);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 6 — TREASURY TRANSFERS (8 checks)                  */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 6 — TREASURY TRANSFERS');

    /* Give ta1 balance via direct MongoDB update for the transfer test */
    const TreasuryAccount = mongoose.model('TreasuryAccount');
    await TreasuryAccount.findByIdAndUpdate(ta1Id, { $set: { balance: 10000 } });

    const transferRes = await admin.post('/treasury/transfers', {
      fromAccountId: ta1Id,
      toAccountId: ta2Id,
      amount: 2000,
      purpose: `${TAG} test transfer`,
    });
    check('36. POST /treasury/transfers → create transfer', transferRes.status === 201, { s: transferRes.status, d: transferRes.data });
    const transferId = transferRes.data?.data?._id;
    if (transferId) cleanupTransferIds.push(transferId);
    check('   transfer status is pending', transferRes.data?.data?.status === 'pending', transferRes.data?.data?.status);

    const listTransfers = await admin.get('/treasury/transfers');
    check('37. GET /treasury/transfers → list transfers', listTransfers.status === 200 && (listTransfers.data?.transfers?.length ?? 0) >= 1, { s: listTransfers.status, count: listTransfers.data?.transfers?.length });

    if (transferId) {
      const approveRes = await admin.put(`/treasury/transfers/${transferId}/approve`, {});
      check('38. PUT /transfers/:id/approve → approve', approveRes.status === 200 && approveRes.data?.data?.status === 'approved', { s: approveRes.status, d: approveRes.data?.data?.status });
    }

    if (transferId) {
      const completeRes = await admin.put(`/treasury/transfers/${transferId}/complete`, {});
      check('39. PUT /transfers/:id/complete → complete', completeRes.status === 200 && completeRes.data?.data?.status === 'completed', { s: completeRes.status, d: completeRes.data?.data?.status });
    }

    /* Create a second transfer to test cancel */
    const transfer2Res = await admin.post('/treasury/transfers', {
      fromAccountId: ta1Id,
      toAccountId: ta2Id,
      amount: 500,
      purpose: `${TAG} cancel test`,
    });
    const transfer2Id = transfer2Res.data?.data?._id;
    if (transfer2Id) {
      const cancelRes = await admin.put(`/treasury/transfers/${transfer2Id}/cancel`, { reason: `${TAG} cancel reason` });
      check('40. PUT /transfers/:id/cancel → cancel', cancelRes.status === 200 && cancelRes.data?.data?.status === 'cancelled', { s: cancelRes.status, d: cancelRes.data?.data?.status });
    }

    const sameAccountTransfer = await admin.post('/treasury/transfers', {
      fromAccountId: ta1Id,
      toAccountId: ta1Id,
      amount: 100,
    });
    check('41. POST same-account transfer → 400', sameAccountTransfer.status === 400, sameAccountTransfer.status);

    if (transferId) {
      const getTransfer = await admin.get(`/treasury/transfers/${transferId}`);
      check('42. GET /treasury/transfers/:id → get single', getTransfer.status === 200 && getTransfer.data?.data?._id === transferId, getTransfer.status);
    }

    const invalidTransfer = await admin.put(`/treasury/transfers/${new mongoose.Types.ObjectId()}/approve`, {});
    check('43. PUT /transfers/:invalidId/approve → 404', invalidTransfer.status === 404, invalidTransfer.status);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 7 — DAILY CLOSE (5 checks)                         */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 7 — DAILY CLOSE');

    const today = new Date().toISOString().slice(0, 10);
    const dailyCloseRes = await admin.post('/treasury/daily-close', {
      closeDate: today,
    });
    check('44. POST /treasury/daily-close → create daily close', dailyCloseRes.status === 201, { s: dailyCloseRes.status, d: dailyCloseRes.data });
    const dailyCloseId = dailyCloseRes.data?.data?._id;
    if (dailyCloseId) cleanupDailyCloseIds.push(dailyCloseId);

    const dupDailyClose = await admin.post('/treasury/daily-close', { closeDate: today });
    check('45. POST duplicate daily close → 409', dupDailyClose.status === 409, dupDailyClose.status);

    if (dailyCloseId) {
      const closeDayRes = await admin.put(`/treasury/daily-close/${dailyCloseId}/close`, { actualCash: 5000 });
      check('46. PUT /daily-close/:id/close → close day', closeDayRes.status === 200 && closeDayRes.data?.data?.status === 'closed', { s: closeDayRes.status, d: closeDayRes.data?.data?.status });
    }

    if (dailyCloseId) {
      const reviewRes = await admin.put(`/treasury/daily-close/${dailyCloseId}/review`, {});
      check('47. PUT /daily-close/:id/review → review', reviewRes.status === 200 && reviewRes.data?.data?.status === 'reviewed', { s: reviewRes.status, d: reviewRes.data?.data?.status });
    }

    const listDailyClose = await admin.get('/treasury/daily-close');
    check('48. GET /treasury/daily-close → list', listDailyClose.status === 200, listDailyClose.status);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 8 — TREASURY DASHBOARD (2 checks)                  */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 8 — TREASURY DASHBOARD');

    const dashRes = await admin.get('/treasury/dashboard');
    check('49. GET /treasury/dashboard → returns data', dashRes.status === 200 && dashRes.data?.data !== undefined, { s: dashRes.status, keys: Object.keys(dashRes.data?.data || {}) });

    const filteredDash = await admin.get('/treasury/dashboard', { params: { branch: new mongoose.Types.ObjectId().toString() } });
    check('50. GET /treasury/dashboard?branch=xxx → filtered', filteredDash.status === 200, filteredDash.status);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 9 — EXPENSE API (10 checks)                        */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 9 — EXPENSE API');

    const expRes = await admin.post('/expenses', {
      title: `${TAG} Expense`,
      category: 'operational',
      amount: 1500,
    });
    check('51. POST /expenses → create expense', expRes.status === 201, { s: expRes.status, d: expRes.data });
    const expenseId = expRes.data?.data?._id;
    if (expenseId) cleanupExpenseIds.push(expenseId);
    check('   expense has EXP number', !!expRes.data?.data?.expenseNumber, expRes.data?.data?.expenseNumber);

    const listExpenses = await admin.get('/expenses');
    check('52. GET /expenses → list expenses', listExpenses.status === 200 && (listExpenses.data?.expenses?.length ?? 0) >= 1, { s: listExpenses.status, count: listExpenses.data?.expenses?.length });

    if (expenseId) {
      const submitRes = await admin.put(`/expenses/${expenseId}/submit`, {});
      check('53. PUT /expenses/:id/submit → submit', submitRes.status === 200 && submitRes.data?.data?.status === 'pending_approval', { s: submitRes.status, d: submitRes.data?.data?.status });
    }

    if (expenseId) {
      const approveRes = await admin.put(`/expenses/${expenseId}/approve`, {});
      check('54. PUT /expenses/:id/approve → approve', approveRes.status === 200 && approveRes.data?.data?.status === 'approved', { s: approveRes.status, d: approveRes.data?.data?.status });
    }

    if (expenseId) {
      const payRes = await admin.put(`/expenses/${expenseId}/pay`, {});
      check('55. PUT /expenses/:id/pay → pay', payRes.status === 200 && payRes.data?.data?.status === 'paid', { s: payRes.status, d: payRes.data?.data?.status });
    }

    if (expenseId) {
      const reverseRes = await admin.put(`/expenses/${expenseId}/reverse`, { reason: `${TAG} test reverse` });
      check('56. PUT /expenses/:id/reverse → reverse', reverseRes.status === 200 && reverseRes.data?.data?.status === 'reversed', { s: reverseRes.status, d: reverseRes.data?.data?.status });
    }

    const expDash = await admin.get('/expenses/dashboard');
    check('57. GET /expenses/dashboard → dashboard', expDash.status === 200, expDash.status);

    const badCategory = await admin.post('/expenses', {
      title: `${TAG} Bad`,
      category: 'invalid_category',
      amount: 100,
    });
    check('58. POST expense with invalid category → 400', badCategory.status === 400, badCategory.status);

    if (expenseId) {
      const getExpense = await admin.get(`/expenses/${expenseId}`);
      check('59. GET /expenses/:id → get single', getExpense.status === 200 && getExpense.data?.data?._id === expenseId, getExpense.status);
    }

    const invalidExpense = await admin.put(`/expenses/${new mongoose.Types.ObjectId()}/submit`, {});
    check('60. PUT /expenses/:invalidId/submit → 404', invalidExpense.status === 404, invalidExpense.status);

    /* ════════════════════════════════════════════════════════════ */
    /* SECTION 10 — SUPPLIER SETTLEMENTS (8 checks)               */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ SECTION 10 — SUPPLIER SETTLEMENTS');

    /* Create supplier directly via MongoDB */
    const supplier = await Supplier.create({
      code: `SUP-${TAG}`,
      name: 'E2E Supplier',
      phone: '0500000001',
      email: 'e2e@supplier.com',
    });
    const supplierId = String(supplier._id);

    const settlementRes = await admin.post('/supplier-settlements', {
      supplierId,
      amount: 3000,
      paymentMethod: 'bank_transfer',
    });
    check('61. POST /supplier-settlements → create settlement', settlementRes.status === 201, { s: settlementRes.status, d: settlementRes.data });
    const settlementId = settlementRes.data?.data?._id;
    if (settlementId) cleanupSettlementIds.push(settlementId);
    check('   settlement has number', !!settlementRes.data?.data?.settlementNumber, settlementRes.data?.data?.settlementNumber);

    const listSettlements = await admin.get('/supplier-settlements');
    check('62. GET /supplier-settlements → list', listSettlements.status === 200 && (listSettlements.data?.settlements?.length ?? 0) >= 1, { s: listSettlements.status, count: listSettlements.data?.settlements?.length });

    if (settlementId) {
      const submitSettlement = await admin.put(`/supplier-settlements/${settlementId}/submit`, {});
      check('63. PUT /settlements/:id/submit → submit', submitSettlement.status === 200 && submitSettlement.data?.data?.status === 'submitted', { s: submitSettlement.status, d: submitSettlement.data?.data?.status });
    }

    if (settlementId) {
      const approveSettlement = await admin.put(`/supplier-settlements/${settlementId}/approve`, {});
      check('64. PUT /settlements/:id/approve → approve', approveSettlement.status === 200 && approveSettlement.data?.data?.status === 'approved', { s: approveSettlement.status, d: approveSettlement.data?.data?.status });
    }

    if (settlementId) {
      const paySettlement = await admin.put(`/supplier-settlements/${settlementId}/pay`, {});
      check('65. PUT /settlements/:id/pay → pay', paySettlement.status === 200 && paySettlement.data?.data?.status === 'paid', { s: paySettlement.status, d: paySettlement.data?.data?.status });
    }

    if (settlementId) {
      const reverseSettlement = await admin.put(`/supplier-settlements/${settlementId}/reverse`, { reason: `${TAG} test reverse` });
      check('66. PUT /settlements/:id/reverse → reverse', reverseSettlement.status === 200 && reverseSettlement.data?.data?.status === 'reversed', { s: reverseSettlement.status, d: reverseSettlement.data?.data?.status });
    }

    const ageingRes = await admin.get('/supplier-settlements/ageing');
    check('67. GET /settlements/ageing → ageing report', ageingRes.status === 200, ageingRes.status);

    if (settlementId) {
      const getSettlement = await admin.get(`/supplier-settlements/${settlementId}`);
      check('68. GET /settlements/:id → get single', getSettlement.status === 200 && getSettlement.data?.data?._id === settlementId, getSettlement.status);
    }

  } finally {
    /* ── Cleanup ───────────────────────────────────────────────── */
    console.log('\n▶ CLEANUP');
    const { default: CashDrawer } = await import('../models/CashDrawer');
    const { default: CashierSession } = await import('../models/CashierSession');
    const { default: CashMovement } = await import('../models/CashMovement');
    const { default: TreasuryAccount } = await import('../models/TreasuryAccount');
    const { default: TreasuryTransfer } = await import('../models/TreasuryTransfer');
    const { default: DailyFinancialClose } = await import('../models/DailyFinancialClose');
    const { default: Expense } = await import('../models/Expense');
    const { default: SupplierSettlement } = await import('../models/SupplierSettlement');

    if (cleanupMovementIds.length) {
      await CashMovement.deleteMany({ _id: { $in: cleanupMovementIds } });
      console.log(`  cleaned ${cleanupMovementIds.length} movements`);
    }
    if (cleanupSessionIds.length) {
      await CashierSession.deleteMany({ _id: { $in: cleanupSessionIds } });
      console.log(`  cleaned ${cleanupSessionIds.length} sessions`);
    }
    if (cleanupDrawerIds.length) {
      await CashDrawer.deleteMany({ _id: { $in: cleanupDrawerIds } });
      console.log(`  cleaned ${cleanupDrawerIds.length} drawers`);
    }
    if (cleanupTransferIds.length) {
      await TreasuryTransfer.deleteMany({ _id: { $in: cleanupTransferIds } });
      console.log(`  cleaned ${cleanupTransferIds.length} transfers`);
    }
    if (cleanupAccountIds.length) {
      await TreasuryAccount.deleteMany({ _id: { $in: cleanupAccountIds } });
      console.log(`  cleaned ${cleanupAccountIds.length} treasury accounts`);
    }
    if (cleanupGlAccountIds.length) {
      await Account.deleteMany({ _id: { $in: cleanupGlAccountIds } });
      console.log(`  cleaned ${cleanupGlAccountIds.length} GL accounts`);
    }
    if (cleanupDailyCloseIds.length) {
      await DailyFinancialClose.deleteMany({ _id: { $in: cleanupDailyCloseIds } });
      console.log(`  cleaned ${cleanupDailyCloseIds.length} daily closes`);
    }
    if (cleanupExpenseIds.length) {
      await Expense.deleteMany({ _id: { $in: cleanupExpenseIds } });
      console.log(`  cleaned ${cleanupExpenseIds.length} expenses`);
    }
    if (cleanupSettlementIds.length) {
      await SupplierSettlement.deleteMany({ _id: { $in: cleanupSettlementIds } });
      console.log(`  cleaned ${cleanupSettlementIds.length} settlements`);
    }
    await Supplier.deleteMany({ code: `SUP-${TAG}` });
    console.log('  cleaned test supplier');
    await User.deleteMany({ email: { $regex: new RegExp(`(admin|accountant|cashier|patient)-${STAMP}@`) } });
    console.log('  cleaned test users');
  }

  /* ── Summary ──────────────────────────────────────────────── */
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULTS: ${pass} passed, ${fail} failed (${pass + fail} total)`);
  console.log('════════════════════════════════════════\n');
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
