import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Account from '../../models/Account';
import CashDrawer from '../../models/CashDrawer';
import CashierSession from '../../models/CashierSession';
import CashMovement from '../../models/CashMovement';
import CashDeposit from '../../models/CashDeposit';
import TreasuryAccount from '../../models/TreasuryAccount';
import TreasuryTransfer from '../../models/TreasuryTransfer';
import DailyFinancialClose from '../../models/DailyFinancialClose';
import Expense from '../../models/Expense';
import Supplier from '../../models/Supplier';
import SupplierSettlement from '../../models/SupplierSettlement';

import * as treasuryService from '../treasuryService';
import * as expenseService from '../expenseService';
import * as supplierSettlementService from '../supplierSettlementService';

const TEST_URI = 'mongodb://localhost:27017/dz-treasury-test';

let userId = '';
let glCashAccountId = '';
let glBankAccountId = '';
let glPayableAccountId = '';
let glExpenseAccountId = '';

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.syncIndexes(), Account.syncIndexes(), CashDrawer.syncIndexes(),
    CashierSession.syncIndexes(), CashMovement.syncIndexes(), CashDeposit.syncIndexes(),
    TreasuryAccount.syncIndexes(), TreasuryTransfer.syncIndexes(), DailyFinancialClose.syncIndexes(),
    Expense.syncIndexes(), Supplier.syncIndexes(), SupplierSettlement.syncIndexes(),
  ]);

  const user = await User.create({
    name: 'مستخدم اختبار', email: 'treasury-test@test.local',
    password: await bcrypt.hash('123456', 10), role: 'admin',
  });
  userId = String(user._id);

  const [cashAcc, bankAcc, payableAcc, expenseAcc] = await Promise.all([
    Account.create({ code: '1100', name: 'Cash', nameAr: 'نقدي', type: 'asset', normalBalance: 'debit' }),
    Account.create({ code: '1120', name: 'Bank', nameAr: 'بنك', type: 'asset', normalBalance: 'debit' }),
    Account.create({ code: '2100', name: 'Accounts Payable', nameAr: 'دفعات مستحقة', type: 'liability', normalBalance: 'credit' }),
    Account.create({ code: '5200', name: 'Salaries Expense', nameAr: 'مصروف الرواتب', type: 'expense', normalBalance: 'debit' }),
  ]);
  glCashAccountId = String(cashAcc._id);
  glBankAccountId = String(bankAcc._id);
  glPayableAccountId = String(payableAcc._id);
  glExpenseAccountId = String(expenseAcc._id);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

/* ═══════════════════════════════════════════════════════════════
   CASH DRAWER TESTS
   ═══════════════════════════════════════════════════════════════ */
describe('Cash Drawer CRUD', () => {
  let drawerId = '';

  it('1 -- createDrawer: valid input', async () => {
    const drawer = await treasuryService.createDrawer({
      drawerNumber: 'DRW-001',
      drawerName: 'Main Reception',
      nameAr: 'استقبال رئيسي',
      location: 'Ground Floor',
      defaultCurrency: 'SAR',
      createdBy: userId,
    });
    expect(drawer.drawerNumber).toBe('DRW-001');
    expect(drawer.drawerName).toBe('Main Reception');
    expect(drawer.status).toBe('active');
    drawerId = String(drawer._id);
  });

  it('2 -- createDrawer: duplicate number throws 409', async () => {
    await expect(
      treasuryService.createDrawer({ drawerNumber: 'DRW-001', drawerName: 'Dup', createdBy: userId })
    ).rejects.toMatchObject({ code: 'DRAWER_NUMBER_DUPLICATE', statusCode: 409 });
  });

  it('3 -- getDrawer: valid id returns drawer', async () => {
    const drawer = await treasuryService.getDrawer(drawerId);
    expect(drawer.drawerNumber).toBe('DRW-001');
  });

  it('4 -- getDrawer: invalid id throws 404', async () => {
    await expect(
      treasuryService.getDrawer(new mongoose.Types.ObjectId().toHexString())
    ).rejects.toMatchObject({ code: 'DRAWER_NOT_FOUND', statusCode: 404 });
  });

  it('5 -- listDrawers: returns paginated results', async () => {
    const result = await treasuryService.listDrawers({ page: 1, limit: 10 });
    expect(result.drawers.length).toBeGreaterThanOrEqual(1);
    expect(result.pagination.total).toBeGreaterThanOrEqual(1);
  });

  it('6 -- updateDrawer: valid updates', async () => {
    const updated = await treasuryService.updateDrawer(drawerId, { drawerName: 'Main Reception Updated' });
    expect(updated.drawerName).toBe('Main Reception Updated');
  });
});

/* ═══════════════════════════════════════════════════════════════
   CASHIER SESSION TESTS
   ═══════════════════════════════════════════════════════════════ */
describe('Cashier Sessions', () => {
  let drawerId = '';
  let sessionId = '';

  beforeAll(async () => {
    const drawer = await treasuryService.createDrawer({
      drawerNumber: 'DRW-S01',
      drawerName: 'Session Test Drawer',
      createdBy: userId,
    });
    drawerId = String(drawer._id);
  });

  it('7 -- openSession: valid opening balance', async () => {
    const session = await treasuryService.openSession({
      drawerId,
      cashierId: userId,
      openingBalance: 5000,
      notes: '(shift start)',
      createdBy: userId,
    });
    expect(session.sessionNumber).toMatch(/^CS-\d{4}-\d{6}$/);
    expect(session.openingBalance).toBe(5000);
    expect(session.status).toBe('open');
    sessionId = String(session._id);
  });

  it('8 -- openSession: duplicate open session throws 409', async () => {
    await expect(
      treasuryService.openSession({ drawerId, cashierId: userId, openingBalance: 1000, createdBy: userId })
    ).rejects.toMatchObject({ code: 'SESSION_ALREADY_OPEN', statusCode: 409 });
  });

  it('9 -- closeSession: valid closing balance', async () => {
    const session = await treasuryService.closeSession({
      sessionId,
      actualClosingBalance: 5000,
      closingUserId: userId,
    });
    expect(session.status).toBe('closed');
    expect(session.closed).toBe(true);
    expect(session.expectedClosingBalance).toBe(5000);
    expect(session.difference).toBe(0);
  });

  it('10 -- reconcileSession: reconcile closed session', async () => {
    const session = await treasuryService.reconcileSession({
      sessionId,
      reconciledBy: userId,
      notes: 'reconciled',
    });
    expect(session.status).toBe('reconciled');
  });
});

/* ═══════════════════════════════════════════════════════════════
   CASH MOVEMENTS
   ═══════════════════════════════════════════════════════════════ */
describe('Cash Movements', () => {
  let drawerId = '';
  let sessionId = '';

  beforeAll(async () => {
    const drawer = await treasuryService.createDrawer({
      drawerNumber: 'DRW-M01',
      drawerName: 'Movement Test Drawer',
      createdBy: userId,
    });
    drawerId = String(drawer._id);
    const session = await treasuryService.openSession({
      drawerId,
      cashierId: userId,
      openingBalance: 10000,
      createdBy: userId,
    });
    sessionId = String(session._id);
  });

  it('11 -- recordMovement: collection type', async () => {
    const movement = await treasuryService.recordMovement({
      movementType: 'collection',
      drawerId,
      sessionId,
      amount: 1500,
      description: 'Patient payment',
      createdBy: userId,
    });
    expect(movement.movementNumber).toMatch(/^CM-\d{4}-\d{6}$/);
    expect(movement.amount).toBe(1500);
    expect(movement.movementType).toBe('collection');
  });

  it('12 -- recordMovement: idempotency key prevents duplicate', async () => {
    const first = await treasuryService.recordMovement({
      movementType: 'collection',
      drawerId,
      sessionId,
      amount: 100,
      idempotencyKey: 'idem-test-001',
      createdBy: userId,
    });
    const second = await treasuryService.recordMovement({
      movementType: 'collection',
      drawerId,
      sessionId,
      amount: 100,
      idempotencyKey: 'idem-test-001',
      createdBy: userId,
    });
    expect(String(first._id)).toBe(String(second._id));
  });

  it('13 -- recordMovement: invalid session throws 400', async () => {
    // Create a fresh drawer + session that we can close cleanly
    const freshDrawer = await treasuryService.createDrawer({
      drawerNumber: 'DRW-M02',
      drawerName: 'Close Test Drawer',
      createdBy: userId,
    });
    const freshSession = await treasuryService.openSession({
      drawerId: String(freshDrawer._id),
      cashierId: userId,
      openingBalance: 0,
      createdBy: userId,
    });
    await treasuryService.closeSession({
      sessionId: String(freshSession._id),
      actualClosingBalance: 0,
      closingUserId: userId,
    });
    await expect(
      treasuryService.recordMovement({
        movementType: 'collection',
        drawerId: String(freshDrawer._id),
        sessionId: String(freshSession._id),
        amount: 100,
        createdBy: userId,
      })
    ).rejects.toMatchObject({ code: 'SESSION_NOT_OPEN', statusCode: 400 });
  });

  it('14 -- reverseMovement: creates reversal entry', async () => {
    const movement = await treasuryService.recordMovement({
      movementType: 'petty_cash',
      drawerId,
      sessionId,
      amount: 200,
      description: 'Office supplies',
      createdBy: userId,
    });
    const reversed = await treasuryService.reverseMovement({
      movementId: String(movement._id),
      reason: 'Wrong amount',
      reversedBy: userId,
    });
    expect(reversed.movementType).toBe('reversal');
    expect(reversed.amount).toBe(200);
  });

  it('15 -- listMovements: returns results', async () => {
    const result = await treasuryService.listMovements({ drawerId, page: 1, limit: 20 });
    expect(result.movements.length).toBeGreaterThan(0);
  });
});

/* ═══════════════════════════════════════════════════════════════
   TREASURY ACCOUNTS
   ═══════════════════════════════════════════════════════════════ */
describe('Treasury Accounts', () => {
  let treasuryAccountId = '';

  it('16 -- createTreasuryAccount: bank type', async () => {
    const account = await treasuryService.createTreasuryAccount({
      accountNumber: 'TA-001',
      accountName: 'Main Bank Account',
      nameAr: 'الحساب البنكي الرئيسي',
      type: 'bank',
      bankName: 'Al Rajhi',
      glAccountId: glBankAccountId,
      createdBy: userId,
    });
    expect(account.accountNumber).toBe('TA-001');
    expect(account.balance).toBe(0);
    treasuryAccountId = String(account._id);
  });

  it('17 -- createTreasuryAccount: duplicate throws 409', async () => {
    await expect(
      treasuryService.createTreasuryAccount({
        accountNumber: 'TA-001',
        accountName: 'Dup',
        type: 'bank',
        glAccountId: glBankAccountId,
        createdBy: userId,
      })
    ).rejects.toMatchObject({ code: 'TREASURY_ACCOUNT_DUPLICATE', statusCode: 409 });
  });

  it('18 -- listTreasuryAccounts: returns all', async () => {
    const accounts = await treasuryService.listTreasuryAccounts({});
    expect(accounts.length).toBeGreaterThanOrEqual(1);
  });
});

/* ═══════════════════════════════════════════════════════════════
   TREASURY TRANSFERS
   ═══════════════════════════════════════════════════════════════ */
describe('Treasury Transfers', () => {
  let fromAccountId = '';
  let toAccountId = '';
  let transferId = '';

  beforeAll(async () => {
    const from = await treasuryService.createTreasuryAccount({
      accountNumber: 'TF-FROM',
      accountName: 'Source',
      type: 'bank',
      glAccountId: glBankAccountId,
      createdBy: userId,
    });
    fromAccountId = String(from._id);
    // Seed balance so transfer creation passes balance check
    await TreasuryAccount.findByIdAndUpdate(from._id, { $set: { balance: 100000 } });
    const to = await treasuryService.createTreasuryAccount({
      accountNumber: 'TF-TO',
      accountName: 'Target',
      type: 'bank',
      glAccountId: glBankAccountId,
      createdBy: userId,
    });
    toAccountId = String(to._id);
  });

  it('19 -- createTransfer: valid transfer', async () => {
    const transfer = await treasuryService.createTransfer({
      fromAccountId,
      toAccountId,
      amount: 5000,
      purpose: 'Cash allocation',
      createdBy: userId,
    });
    expect(transfer.transferNumber).toMatch(/^TRF-\d{4}-\d{6}$/);
    expect(transfer.status).toBe('pending');
    transferId = String(transfer._id);
  });

  it('20 -- createTransfer: same account throws 400', async () => {
    await expect(
      treasuryService.createTransfer({ fromAccountId, toAccountId: fromAccountId, amount: 100, createdBy: userId })
    ).rejects.toMatchObject({ code: 'SAME_ACCOUNT_TRANSFER', statusCode: 400 });
  });

  it('21 -- approveTransfer: valid approval', async () => {
    const transfer = await treasuryService.approveTransfer({ transferId, approvedBy: userId });
    expect(transfer.status).toBe('approved');
  });

  it('22 -- completeTransfer: deducts from source, credits target', async () => {
    const transfer = await treasuryService.completeTransfer({ transferId, completedBy: userId });
    expect(transfer.status).toBe('completed');

    const from = await treasuryService.getTreasuryAccount(fromAccountId);
    const to = await treasuryService.getTreasuryAccount(toAccountId);
    expect(from.balance).toBe(95000);
    expect(to.balance).toBe(5000);
  });

  it('23 -- cancelTransfer: pending transfer', async () => {
    const t = await treasuryService.createTransfer({ fromAccountId, toAccountId, amount: 100, createdBy: userId });
    const cancelled = await treasuryService.cancelTransfer({ transferId: String(t._id), cancelledBy: userId, reason: 'Changed mind' });
    expect(cancelled.status).toBe('cancelled');
  });
});

/* ═══════════════════════════════════════════════════════════════
   DAILY FINANCIAL CLOSE
   ═══════════════════════════════════════════════════════════════ */
describe('Daily Financial Close', () => {
  it('24 -- createDailyClose: valid date', async () => {
    const close = await treasuryService.createDailyClose({
      closeDate: new Date('2026-08-25'),
      createdBy: userId,
    });
    expect(close.status).toBe('open');
  });

  it('25 -- createDailyClose: duplicate date throws 409', async () => {
    await expect(
      treasuryService.createDailyClose({ closeDate: new Date('2026-08-25'), createdBy: userId })
    ).rejects.toMatchObject({ code: 'DAILY_CLOSE_EXISTS', statusCode: 409 });
  });

  it('26 -- closeDay: close with matching cash', async () => {
    const all = await treasuryService.listDailyCloses({});
    const closeId = String(all.closes[0]._id);
    const closed = await treasuryService.closeDay({ closeId, actualCash: 0, closedBy: userId });
    expect(closed.status).toBe('closed');
    expect(closed.cashVariance).toBe(0);
  });
});

/* ═══════════════════════════════════════════════════════════════
   EXPENSE SERVICE TESTS
   ═══════════════════════════════════════════════════════════════ */
describe('Expense Service', () => {
  let expenseId = '';

  it('27 -- createExpense: valid expense', async () => {
    const expense = await expenseService.createExpense({
      title: 'Office Rent',
      titleAr: 'إيجار مكتب',
      category: 'operational',
      amount: 15000,
      taxAmount: 2250,
      paymentMethod: 'bank_transfer',
      priority: 'high',
      createdBy: userId,
    });
    expect(expense.expenseNumber).toMatch(/^EXP-\d{4}-\d{6}$/);
    expect(expense.totalAmount).toBe(17250);
    expect(expense.status).toBe('draft');
    expenseId = String(expense._id);
  });

  it('28 -- submitExpense: draft to pending_approval', async () => {
    const submitted = await expenseService.submitExpense(expenseId, userId);
    expect(submitted.status).toBe('pending_approval');
  });

  it('29 -- approveExpense: pending to approved', async () => {
    const approved = await expenseService.approveExpense({ expenseId, approvedBy: userId });
    expect(approved.status).toBe('approved');
  });

  it('30 -- payExpense: approved to paid', async () => {
    const paid = await expenseService.payExpense({ expenseId, paidBy: userId, paymentReference: 'BNK-123' });
    expect(paid.status).toBe('paid');
  });

  it('31 -- reverseExpense: paid to reversed', async () => {
    const reversed = await expenseService.reverseExpense({ expenseId, reversedBy: userId, reason: 'Duplicate' });
    expect(reversed.status).toBe('reversed');
  });

  it('32 -- rejectExpense: pending_approval to rejected', async () => {
    const exp = await expenseService.createExpense({
      title: 'Test Reject',
      category: 'other',
      amount: 500,
      createdBy: userId,
    });
    await expenseService.submitExpense(String(exp._id), userId);
    const rejected = await expenseService.rejectExpense({
      expenseId: String(exp._id),
      rejectedBy: userId,
      reason: 'Not needed',
    });
    expect(rejected.status).toBe('rejected');
  });

  it('33 -- getExpenseDashboard: returns summary', async () => {
    const dashboard = await expenseService.getExpenseDashboard({});
    expect(dashboard).toHaveProperty('statusBreakdown');
    expect(dashboard).toHaveProperty('pendingApproval');
  });
});

/* ═══════════════════════════════════════════════════════════════
   SUPPLIER SETTLEMENT TESTS
   ═══════════════════════════════════════════════════════════════ */
describe('Supplier Settlement Service', () => {
  let supplierId = '';
  let settlementId = '';

  beforeAll(async () => {
    const supplier = await Supplier.create({
      code: 'SUP-TEST-001',
      name: 'Test Supplier Co',
      company: 'TestCo',
      phone: '0500000000',
      email: 'test@supplier.com',
    });
    supplierId = String(supplier._id);
  });

  it('34 -- createSettlement: valid settlement', async () => {
    const settlement = await supplierSettlementService.createSettlement({
      supplierId,
      amount: 25000,
      paymentMethod: 'bank_transfer',
      invoiceRefs: ['INV-001', 'INV-002'],
      notes: 'Monthly payment',
      createdBy: userId,
    });
    expect(settlement.settlementNumber).toMatch(/^SET-\d{4}-\d{6}$/);
    expect(settlement.status).toBe('draft');
    settlementId = String(settlement._id);
  });

  it('35 -- submitSettlement: draft to pending_approval', async () => {
    const submitted = await supplierSettlementService.submitSettlement(settlementId, userId);
    expect(submitted.status).toBe('pending_approval');
  });

  it('36 -- approveSettlement: pending to approved', async () => {
    const approved = await supplierSettlementService.approveSettlement({ settlementId, approvedBy: userId });
    expect(approved.status).toBe('approved');
  });

  it('37 -- paySettlement: approved to paid', async () => {
    const paid = await supplierSettlementService.paySettlement({ settlementId, paidBy: userId });
    expect(paid.status).toBe('paid');
  });

  it('38 -- reverseSettlement: paid to reversed', async () => {
    const reversed = await supplierSettlementService.reverseSettlement({
      settlementId,
      reversedBy: userId,
      reason: 'Wrong amount',
    });
    expect(reversed.status).toBe('reversed');
  });

  it('39 -- cancelSettlement: draft to cancelled', async () => {
    const s = await supplierSettlementService.createSettlement({
      supplierId,
      amount: 5000,
      paymentMethod: 'cash',
      createdBy: userId,
    });
    const cancelled = await supplierSettlementService.cancelSettlement({
      settlementId: String(s._id),
      cancelledBy: userId,
      reason: 'No longer needed',
    });
    expect(cancelled.status).toBe('cancelled');
  });

  it('40 -- getPayableAgeing: returns ageing report', async () => {
    const ageing = await supplierSettlementService.getPayableAgeing({});
    expect(ageing).toHaveProperty('summary');
    expect(ageing).toHaveProperty('ageing');
  });
});
