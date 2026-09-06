/**
 * Phase 11 Accounting migration — IDEMPOTENT. Safe to re-run; each step
 * skips work that is already done and never mutates migrated outputs.
 *
 *   A. Create 16 system accounts (chart of accounts)
 *   B. Create current year accounting period if not exists
 *
 * Run:  npx ts-node --transpile-only src/scripts/migrate-accounting.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import Account from '../models/Account';
import AccountingPeriod from '../models/AccountingPeriod';

const MONGO_URI =
  process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';

interface AccountDef {
  code: string;
  name: string;
  nameAr: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  normalBalance: 'debit' | 'credit';
}

const SYSTEM_ACCOUNTS: AccountDef[] = [
  { code: '1100', name: 'Cash', nameAr: 'الصندوق', type: 'asset', normalBalance: 'debit' },
  { code: '1120', name: 'Bank', nameAr: 'البنك', type: 'asset', normalBalance: 'debit' },
  { code: '1200', name: 'Accounts Receivable', nameAr: 'الذمم المدينة', type: 'asset', normalBalance: 'debit' },
  { code: '1210', name: 'Insurance Receivable', nameAr: 'مبالغ التأمين المدينة', type: 'asset', normalBalance: 'debit' },
  { code: '1300', name: 'Inventory', nameAr: 'المخزون', type: 'asset', normalBalance: 'debit' },
  { code: '2100', name: 'Accounts Payable', nameAr: 'الذمم الدائنة', type: 'liability', normalBalance: 'credit' },
  { code: '2200', name: 'Tax Payable', nameAr: 'الضرائب المستحقة', type: 'liability', normalBalance: 'credit' },
  { code: '3000', name: 'Equity', nameAr: 'حقوق الملكية', type: 'equity', normalBalance: 'credit' },
  { code: '4100', name: 'Consultation Revenue', nameAr: 'إيراد الاستشارات', type: 'revenue', normalBalance: 'credit' },
  { code: '4200', name: 'Laboratory Revenue', nameAr: 'إيراد المختبر', type: 'revenue', normalBalance: 'credit' },
  { code: '4300', name: 'Radiology Revenue', nameAr: 'إيراد الأشعة', type: 'revenue', normalBalance: 'credit' },
  { code: '4400', name: 'Pharmacy Revenue', nameAr: 'إيراد الصيدلية', type: 'revenue', normalBalance: 'credit' },
  { code: '5100', name: 'Medication Purchases', nameAr: 'مشتريات الأدوية', type: 'expense', normalBalance: 'debit' },
  { code: '5200', name: 'Salaries', nameAr: 'الرواتب', type: 'expense', normalBalance: 'debit' },
  { code: '5300', name: 'Rent', nameAr: 'الإيجار', type: 'expense', normalBalance: 'debit' },
  { code: '5400', name: 'Utilities', nameAr: 'المرافق العامة', type: 'expense', normalBalance: 'debit' },
];

async function main() {
  console.log(`[migrate-accounting] connecting to ${MONGO_URI}`);
  await mongoose.connect(MONGO_URI);

  try {
    /* ── Sync indexes ── */
    await Promise.all([
      Account.syncIndexes(),
      AccountingPeriod.syncIndexes(),
    ]);
    console.log('[migrate-accounting] indexes synced');

    /* ── A. System accounts ── */
    let created = 0;
    for (const def of SYSTEM_ACCOUNTS) {
      const result = await Account.findOneAndUpdate(
        { code: def.code },
        {
          $setOnInsert: {
            code: def.code,
            name: def.name,
            nameAr: def.nameAr,
            type: def.type,
            normalBalance: def.normalBalance,
            level: 0,
            isActive: true,
            isSystemAccount: true,
            description: `System account — ${def.name}`,
          },
        },
        { upsert: true, new: true, rawResult: true }
      );
      const wasInserted = !!(result as any).lastErrorObject?.upserted;
      if (wasInserted) created++;
      console.log(`  ${def.code} ${def.name}: ${wasInserted ? 'CREATED' : 'EXISTS'}`);
    }
    console.log(`[migrate-accounting] A: ${created} accounts created, ${SYSTEM_ACCOUNTS.length - created} already existed`);

    /* ── B. Current year accounting period ── */
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    const existingPeriod = await AccountingPeriod.findOne({ year: currentYear, month: currentMonth });
    if (!existingPeriod) {
      const startDate = new Date(currentYear, currentMonth - 1, 1);
      const endDate = new Date(currentYear, currentMonth, 0, 23, 59, 59, 999);
      await AccountingPeriod.create({
        year: currentYear,
        month: currentMonth,
        startDate,
        endDate,
        status: 'open',
      });
      console.log(`[migrate-accounting] B: created period ${currentYear}-${String(currentMonth).padStart(2, '0')}`);
    } else {
      console.log(`[migrate-accounting] B: period ${currentYear}-${String(currentMonth).padStart(2, '0')} already exists`);
    }

    console.log('[migrate-accounting] DONE');
    process.exit(0);
  } catch (err) {
    console.error('[migrate-accounting] FAILED:', err);
    process.exit(1);
  }
}

main();
