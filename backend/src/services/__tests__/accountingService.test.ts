import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Account from '../../models/Account';
import JournalEntry from '../../models/JournalEntry';
import AccountingPeriod from '../../models/AccountingPeriod';
import Invoice from '../../models/Invoice';
import InsuranceClaim from '../../models/InsuranceClaim';

import {
  createAccount,
  updateAccount,
  toggleAccountActive,
  getAccountHierarchy,
  createJournal,
  addJournalLine,
  validateJournal,
  postJournal,
  reverseJournal,
  createPeriod,
  closePeriod,
  getTrialBalance,
  getGeneralLedger,
  getProfitAndLoss,
  getBalanceSheet,
  getAccountsReceivable,
  getDashboard,
} from '../accountingService';

const TEST_URI = 'mongodb://localhost:27017/dz-accounting-test';

let userId = '';
const audit = { userId: '', req: {} as any };

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.syncIndexes(),
    Account.syncIndexes(),
    JournalEntry.syncIndexes(),
    AccountingPeriod.syncIndexes(),
    Invoice.syncIndexes(),
    InsuranceClaim.syncIndexes(),
  ]);

  const user = await User.create({
    name: 'مستخدم اختبار',
    email: 'acc-test@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'admin',
  });
  userId = String(user._id);
  audit.userId = userId;
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

/* ═══════════════════════════════════════════════════════════════
   ACCOUNT CRUD (8 tests)
   ═══════════════════════════════════════════════════════════════ */

describe('Account CRUD', () => {
  let assetAccountId = '';
  let revenueAccountId = '';

  it('1 — createAccount: asset type (debit balance)', async () => {
    const account = await createAccount({
      code: '1000',
      name: 'Cash',
      nameAr: 'الصندوق',
      type: 'asset',
      normalBalance: 'debit',
    });
    expect(account._id).toBeDefined();
    expect(account.code).toBe('1000');
    expect(account.type).toBe('asset');
    expect(account.normalBalance).toBe('debit');
    expect(account.level).toBe(0);
    expect(account.isActive).toBe(true);
    assetAccountId = String(account._id);
  });

  it('2 — createAccount: revenue type (credit balance)', async () => {
    const account = await createAccount({
      code: '4000',
      name: 'Service Revenue',
      nameAr: 'إيراد الخدمات',
      type: 'revenue',
      normalBalance: 'credit',
    });
    expect(account._id).toBeDefined();
    expect(account.type).toBe('revenue');
    expect(account.normalBalance).toBe('credit');
    revenueAccountId = String(account._id);
  });

  it('3 — createAccount: duplicate code rejection', async () => {
    await expect(
      createAccount({
        code: '1000',
        name: 'Duplicate Cash',
        nameAr: 'صندوق مكرر',
        type: 'asset',
        normalBalance: 'debit',
      })
    ).rejects.toMatchObject({ code: 'ACCOUNT_CODE_EXISTS' });
  });

  it('4 — createAccount: hierarchy (parent → child → level)', async () => {
    const parent = await createAccount({
      code: '2000',
      name: 'Payables',
      nameAr: 'الذمم الدائنة',
      type: 'liability',
      normalBalance: 'credit',
    });
    const child = await createAccount({
      code: '2100',
      name: 'Accounts Payable — Suppliers',
      nameAr: 'ذمم الموردين',
      type: 'liability',
      parentId: String(parent._id),
      normalBalance: 'credit',
    });
    expect(child.level).toBe(1);
    expect(String(child.parent)).toBe(String(parent._id));

    const grandchild = await createAccount({
      code: '2110',
      name: 'AP — Primary Supplier',
      nameAr: 'ذمم المورد الرئيسي',
      type: 'liability',
      parentId: String(child._id),
      normalBalance: 'credit',
    });
    expect(grandchild.level).toBe(2);
  });

  it('5 — createAccount: circular reference prevention', async () => {
    // Create A → B chain, then inject a cycle in the DB, then verify creation fails
    const a = await createAccount({
      code: '3000',
      name: 'Equity',
      nameAr: 'حقوق الملكية',
      type: 'equity',
      normalBalance: 'credit',
    });
    const b = await createAccount({
      code: '3100',
      name: 'Retained Earnings',
      nameAr: 'الأرباح المحتجزة',
      type: 'equity',
      parentId: String(a._id),
      normalBalance: 'credit',
    });

    // Inject cycle: A.parent = B  (now A→B→A)
    await Account.findByIdAndUpdate(a._id, { parent: b._id });

    // Creating an account under A should detect A→B→A cycle
    await expect(
      createAccount({
        code: '3200',
        name: 'Trying circular',
        nameAr: 'محاولة دائرية',
        type: 'equity',
        parentId: String(a._id),
        normalBalance: 'credit',
      })
    ).rejects.toMatchObject({ code: 'ACCOUNT_PARENT_INVALID' });
  });

  it('6 — updateAccount: success', async () => {
    const account = await updateAccount(assetAccountId, {
      name: 'Cash & Bank',
      nameAr: 'الصندوق والبنك',
      description: 'Updated description',
    });
    expect(account.name).toBe('Cash & Bank');
    expect(account.nameAr).toBe('الصندوق والبنك');
    expect(account.description).toBe('Updated description');
  });

  it('7 — toggleAccountActive: success', async () => {
    const toggled = await toggleAccountActive(assetAccountId, false);
    expect(toggled.isActive).toBe(false);

    const reactivated = await toggleAccountActive(assetAccountId, true);
    expect(reactivated.isActive).toBe(true);
  });

  it('8 — getAccountHierarchy: returns sorted by code', async () => {
    const hierarchy = await getAccountHierarchy();
    expect(hierarchy.length).toBeGreaterThanOrEqual(3);
    const codes = hierarchy.map((a: any) => a.code);
    const sorted = [...codes].sort();
    expect(codes).toEqual(sorted);
  });
});

/* ═══════════════════════════════════════════════════════════════
   JOURNAL LIFECYCLE (12 tests)
   ═══════════════════════════════════════════════════════════════ */

describe('Journal Lifecycle', () => {
  let cashAccount = '';
  let revenueAccount = '';
  let expenseAccount = '';
  let liabilityAccount = '';
  let draftJournalId = '';

  beforeAll(async () => {
    const cash = await createAccount({
      code: '1100',
      name: 'Operating Cash',
      nameAr: 'صندوق التشغيل',
      type: 'asset',
      normalBalance: 'debit',
    });
    cashAccount = String(cash._id);

    const rev = await createAccount({
      code: '4100',
      name: 'Consultation Revenue',
      nameAr: 'إيراد الاستشارات',
      type: 'revenue',
      normalBalance: 'credit',
    });
    revenueAccount = String(rev._id);

    const exp = await createAccount({
      code: '5100',
      name: 'Rent Expense',
      nameAr: 'مصروف الإيجار',
      type: 'expense',
      normalBalance: 'debit',
    });
    expenseAccount = String(exp._id);

    const liab = await createAccount({
      code: '2200',
      name: 'Unearned Revenue',
      nameAr: 'إيرادات مقدمة',
      type: 'liability',
      normalBalance: 'credit',
    });
    liabilityAccount = String(liab._id);
  });

  it('9 — createJournal: basic 2-line balanced entry', async () => {
    const journal = await createJournal({
      description: 'Consultation fee received',
      lines: [
        { accountId: cashAccount, debit: 500, description: 'Cash received' },
        { accountId: revenueAccount, credit: 500, description: 'Revenue recognized' },
      ],
    });
    expect(journal._id).toBeDefined();
    expect(journal.status).toBe('draft');
    expect(journal.totalDebit).toBe(500);
    expect(journal.totalCredit).toBe(500);
    expect(journal.lines).toHaveLength(2);
    draftJournalId = String(journal._id);
  });

  it('10 — createJournal: rejects unbalanced entry (< 2 lines)', async () => {
    await expect(
      createJournal({
        description: 'Single line',
        lines: [{ accountId: cashAccount, debit: 100 }],
      })
    ).rejects.toMatchObject({ code: 'JOURNAL_INVALID_LINE' });
  });

  it('11 — createJournal: rejects line with both debit and credit', async () => {
    await expect(
      createJournal({
        description: 'Invalid dual entry',
        lines: [
          { accountId: cashAccount, debit: 100, credit: 100 },
          { accountId: revenueAccount, credit: 200 },
        ],
      })
    ).rejects.toMatchObject({ code: 'JOURNAL_INVALID_LINE' });
  });

  it('12 — createJournal: rejects line with neither debit nor credit', async () => {
    await expect(
      createJournal({
        description: 'Zero amount line',
        lines: [
          { accountId: cashAccount, debit: 100 },
          { accountId: revenueAccount, credit: 100, description: 'ok' },
          { accountId: expenseAccount },
        ],
      })
    ).rejects.toMatchObject({ code: 'JOURNAL_INVALID_LINE' });
  });

  it('13 — addJournalLine: adds line to draft', async () => {
    const journal = await addJournalLine(draftJournalId, {
      accountId: expenseAccount,
      debit: 200,
      description: 'Office supplies',
    });
    expect(journal.lines).toHaveLength(3);
    const lastLine = journal.lines[journal.lines.length - 1];
    expect(lastLine.debit).toBe(200);
  });

  it('14 — addJournalLine: rejects adding to posted journal', async () => {
    const freshJournal = await createJournal({
      description: 'Fresh journal for post test',
      lines: [
        { accountId: cashAccount, debit: 100 },
        { accountId: revenueAccount, credit: 100 },
      ],
    });
    const j = await postJournal(String(freshJournal._id), userId);
    await expect(
      addJournalLine(String(j._id), {
        accountId: expenseAccount,
        debit: 50,
      })
    ).rejects.toMatchObject({ code: 'JOURNAL_ALREADY_POSTED' });
  });

  it('15 — validateJournal: valid entry', async () => {
    const journal = await createJournal({
      description: 'Validation test',
      lines: [
        { accountId: cashAccount, debit: 100 },
        { accountId: revenueAccount, credit: 100 },
      ],
    });
    const result = await validateJournal(String(journal._id));
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.totalDebit).toBe(100);
    expect(result.totalCredit).toBe(100);
  });

  it('16 — validateJournal: unbalanced entry', async () => {
    const journal = await createJournal({
      description: 'Unbalanced test',
      lines: [
        { accountId: cashAccount, debit: 300 },
        { accountId: revenueAccount, credit: 100 },
      ],
    });
    const result = await validateJournal(String(journal._id));
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.totalDebit).toBe(300);
    expect(result.totalCredit).toBe(100);
    expect(result.balance).toBe(200);
  });

  it('17 — postJournal: draft → posted', async () => {
    const journal = await createJournal({
      description: 'Post test',
      lines: [
        { accountId: cashAccount, debit: 750 },
        { accountId: revenueAccount, credit: 750 },
      ],
    });
    const posted = await postJournal(String(journal._id), userId);
    expect(posted.status).toBe('posted');
    expect(posted.postedAt).toBeDefined();
    expect(String(posted.postedBy)).toBe(userId);
  });

  it('18 — postJournal: rejects already posted', async () => {
    const journal = await createJournal({
      description: 'Double post test',
      lines: [
        { accountId: cashAccount, debit: 100 },
        { accountId: revenueAccount, credit: 100 },
      ],
    });
    await postJournal(String(journal._id), userId);
    await expect(
      postJournal(String(journal._id), userId)
    ).rejects.toMatchObject({ code: 'JOURNAL_ALREADY_POSTED' });
  });

  it('19 — reverseJournal: creates compensating entry', async () => {
    const journal = await createJournal({
      description: 'Reverse me',
      lines: [
        { accountId: cashAccount, debit: 200 },
        { accountId: revenueAccount, credit: 200 },
      ],
    });
    const posted = await postJournal(String(journal._id), userId);
    const reversal = await reverseJournal(String(posted._id), 'Testing reversal', userId);

    expect(reversal._id).toBeDefined();
    expect(reversal.status).toBe('posted');
    expect(reversal.eventType).toBe('reversal');
    // Reversal lines swap debit ↔ credit
    expect(reversal.totalDebit).toBe(200);
    expect(reversal.totalCredit).toBe(200);

    // Original should be marked reversed
    const original = await JournalEntry.findById(String(journal._id));
    expect(original!.status).toBe('reversed');
    expect(original!.reversalEntry).toBeDefined();
  });

  it('20 — reverseJournal: rejects reversing unposted', async () => {
    const journal = await createJournal({
      description: 'Draft not reversible',
      lines: [
        { accountId: cashAccount, debit: 100 },
        { accountId: revenueAccount, credit: 100 },
      ],
    });
    await expect(
      reverseJournal(String(journal._id), 'test', userId)
    ).rejects.toMatchObject({ code: 'JOURNAL_ALREADY_REVERSED' });
  });
});

/* ═══════════════════════════════════════════════════════════════
   PERIOD MANAGEMENT (4 tests)
   ═══════════════════════════════════════════════════════════════ */

describe('Period Management', () => {
  let periodId = '';

  it('21 — createPeriod: success', async () => {
    const period = await createPeriod(2026, 1);
    expect(period._id).toBeDefined();
    expect(period.year).toBe(2026);
    expect(period.month).toBe(1);
    expect(period.status).toBe('open');
    periodId = String(period._id);
  });

  it('22 — createPeriod: duplicate rejection', async () => {
    await expect(
      createPeriod(2026, 1)
    ).rejects.toMatchObject({ code: 'PERIOD_ALREADY_EXISTS' });
  });

  it('23 — closePeriod: success', async () => {
    // Create a second period with no journals so it can be closed
    const p = await createPeriod(2026, 3);
    const closed = await closePeriod(String(p._id), userId);
    expect(closed.status).toBe('closed');
    expect(closed.closedAt).toBeDefined();
  });

  it('24 — closePeriod: rejects if draft journals exist in period', async () => {
    const p = await createPeriod(2026, 6);
    // Create an account to use in journal
    let acct = await Account.findOne({ code: '1990' });
    if (!acct) {
      acct = await createAccount({
        code: '1990',
        name: 'Period Test Asset',
        nameAr: 'حساب اختبار الفترة',
        type: 'asset',
        normalBalance: 'debit',
      }) as any;
    }
    let revAcct = await Account.findOne({ code: '4990' });
    if (!revAcct) {
      revAcct = await createAccount({
        code: '4990',
        name: 'Period Test Revenue',
        nameAr: 'إيراد اختبار الفترة',
        type: 'revenue',
        normalBalance: 'credit',
      }) as any;
    }
    // Create a draft journal with entryDate in June 2026
    await createJournal({
      entryDate: new Date(2026, 5, 15),
      description: 'Draft in period',
      lines: [
        { accountId: String(acct!._id), debit: 100 },
        { accountId: String(revAcct!._id), credit: 100 },
      ],
    });
    await expect(
      closePeriod(String(p._id), userId)
    ).rejects.toMatchObject({ code: 'PERIOD_HAS_INVALID_DATA' });
  });
});

/* ═══════════════════════════════════════════════════════════════
   REPORTS (6 tests)
   ═══════════════════════════════════════════════════════════════ */

describe('Reports', () => {
  let reportCashAccount = '';
  let reportRevenueAccount = '';
  let reportExpenseAccount = '';
  let reportLiabilityAccount = '';

  beforeAll(async () => {
    const cash = await createAccount({
      code: '1500',
      name: 'Report Cash',
      nameAr: 'صندوق التقارير',
      type: 'asset',
      normalBalance: 'debit',
    });
    reportCashAccount = String(cash._id);

    const rev = await createAccount({
      code: '4500',
      name: 'Report Revenue',
      nameAr: 'إيراد التقارير',
      type: 'revenue',
      normalBalance: 'credit',
    });
    reportRevenueAccount = String(rev._id);

    const exp = await createAccount({
      code: '5500',
      name: 'Report Expense',
      nameAr: 'مصروف التقارير',
      type: 'expense',
      normalBalance: 'debit',
    });
    reportExpenseAccount = String(exp._id);

    const liab = await createAccount({
      code: '2500',
      name: 'Report Liability',
      nameAr: 'التزام التقارير',
      type: 'liability',
      normalBalance: 'credit',
    });
    reportLiabilityAccount = String(liab._id);

    // Seed posted journal entries for reports
    const j1 = await createJournal({
      entryDate: new Date(2026, 0, 10),
      description: 'Revenue cash',
      lines: [
        { accountId: reportCashAccount, debit: 1000 },
        { accountId: reportRevenueAccount, credit: 1000 },
      ],
    });
    await postJournal(String(j1._id), userId);

    const j2 = await createJournal({
      entryDate: new Date(2026, 0, 15),
      description: 'Expense incurred',
      lines: [
        { accountId: reportExpenseAccount, debit: 400 },
        { accountId: reportCashAccount, credit: 400 },
      ],
    });
    await postJournal(String(j2._id), userId);

    const j3 = await createJournal({
      entryDate: new Date(2026, 0, 20),
      description: 'Liability recognized',
      lines: [
        { accountId: reportExpenseAccount, debit: 300 },
        { accountId: reportLiabilityAccount, credit: 300 },
      ],
    });
    await postJournal(String(j3._id), userId);
  });

  it('25 — getTrialBalance: balanced when balanced entries exist', async () => {
    const tb = await getTrialBalance({
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
    });
    expect(tb.isBalanced).toBe(true);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(tb.accounts.length).toBeGreaterThanOrEqual(3);
  });

  it('26 — getGeneralLedger: returns correct entries for account', async () => {
    const ledger = await getGeneralLedger({
      accountId: reportCashAccount,
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
    });
    expect(ledger.account.code).toBe('1500');
    expect(ledger.ledger.length).toBeGreaterThanOrEqual(2);
    const totalDebit = ledger.ledger.reduce((s: number, r: any) => s + r.debit, 0);
    const totalCredit = ledger.ledger.reduce((s: number, r: any) => s + r.credit, 0);
    expect(totalDebit).toBeGreaterThanOrEqual(1000);
    expect(totalCredit).toBe(400);
  });

  it('27 — getProfitAndLoss: shows revenue and expenses', async () => {
    const pl = await getProfitAndLoss({
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
    });
    expect(pl.revenue.total).toBe(1000);
    expect(pl.expenses.total).toBe(700);
    expect(pl.netIncome).toBe(300);
    expect(pl.revenue.accounts.length).toBeGreaterThanOrEqual(1);
    expect(pl.expenses.accounts.length).toBeGreaterThanOrEqual(1);
  });

  it('28 — getBalanceSheet: validates accounting equation', async () => {
    const bs = await getBalanceSheet({ asOfDate: '2026-01-31' });
    // Assets should equal Liabilities + Equity (including net income)
    expect(bs.isBalanced).toBe(true);
  });

  it('29 — getAccountsReceivable: aggregates outstanding invoices', async () => {
    const ar = await getAccountsReceivable();
    expect(ar).toHaveProperty('patientReceivables');
    expect(ar).toHaveProperty('totalPatientOutstanding');
    expect(ar).toHaveProperty('insuranceReceivable');
    expect(ar).toHaveProperty('totalOutstanding');
    expect(typeof ar.totalOutstanding).toBe('number');
  });

  it('30 — getDashboard: returns summary stats', async () => {
    const dash = await getDashboard();
    expect(dash).toHaveProperty('today');
    expect(dash).toHaveProperty('currentPeriod');
    expect(dash).toHaveProperty('accountCount');
    expect(dash).toHaveProperty('draftJournals');
    expect(typeof dash.accountCount).toBe('number');
    expect(dash.accountCount).toBeGreaterThanOrEqual(5);
    expect(typeof dash.draftJournals).toBe('number');
  });
});

/* ═══════════════════════════════════════════════════════════════
   IDEMPOTENCY (4 tests)
   ═══════════════════════════════════════════════════════════════ */

describe('Idempotency', () => {
  let idemCashAccount = '';
  let idemRevenueAccount = '';

  beforeAll(async () => {
    const cash = await createAccount({
      code: '1600',
      name: 'Idempotency Cash',
      nameAr: 'صندوق المطابقة',
      type: 'asset',
      normalBalance: 'debit',
    });
    idemCashAccount = String(cash._id);

    const rev = await createAccount({
      code: '4600',
      name: 'Idempotency Revenue',
      nameAr: 'إيراد المطابقة',
      type: 'revenue',
      normalBalance: 'credit',
    });
    idemRevenueAccount = String(rev._id);
  });

  it('31 — createJournal with idempotencyKey: returns same journal on duplicate', async () => {
    const key = 'idem-key-001';
    const first = await createJournal({
      description: 'Idempotent journal',
      idempotencyKey: key,
      lines: [
        { accountId: idemCashAccount, debit: 150 },
        { accountId: idemRevenueAccount, credit: 150 },
      ],
    });
    const second = await createJournal({
      description: 'Should not create new',
      idempotencyKey: key,
      lines: [
        { accountId: idemCashAccount, debit: 999 },
        { accountId: idemRevenueAccount, credit: 999 },
      ],
    });
    expect(String(second._id)).toBe(String(first._id));
    expect(second.description).toBe('Idempotent journal');
  });

  it('32 — createJournal with sourceType+sourceId+eventType: returns existing on duplicate', async () => {
    const sourceId = new mongoose.Types.ObjectId();
    const first = await createJournal({
      description: 'Source anchor test',
      sourceType: 'invoice',
      sourceId: String(sourceId),
      eventType: 'invoice_issued',
      lines: [
        { accountId: idemCashAccount, debit: 200 },
        { accountId: idemRevenueAccount, credit: 200 },
      ],
    });
    const second = await createJournal({
      description: 'Should be same',
      sourceType: 'invoice',
      sourceId: String(sourceId),
      eventType: 'invoice_issued',
      lines: [
        { accountId: idemCashAccount, debit: 999 },
        { accountId: idemRevenueAccount, credit: 999 },
      ],
    });
    expect(String(second._id)).toBe(String(first._id));
  });

  it('33 — postJournal: atomic (concurrent call returns same result)', async () => {
    const journal = await createJournal({
      description: 'Concurrency test',
      lines: [
        { accountId: idemCashAccount, debit: 300 },
        { accountId: idemRevenueAccount, credit: 300 },
      ],
    });
    const id = String(journal._id);

    const results = await Promise.allSettled([
      postJournal(id, userId),
      postJournal(id, userId),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    // Exactly one should succeed
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const posted = (fulfilled[0] as PromiseFulfilledResult<any>).value;
    expect(posted.status).toBe('posted');
  });

  it('34 — createAccount: concurrent same code → one account', async () => {
    const results = await Promise.allSettled([
      createAccount({
        code: '1700',
        name: 'Concurrent A',
        nameAr: 'حساب متزامن أ',
        type: 'asset',
        normalBalance: 'debit',
      }),
      createAccount({
        code: '1700',
        name: 'Concurrent B',
        nameAr: 'حساب متزامن ب',
        type: 'asset',
        normalBalance: 'debit',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const accountCount = await Account.countDocuments({ code: '1700' });
    expect(accountCount).toBe(1);
  });
});
