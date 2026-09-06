/**
 * Phase 11 Accounting — Demo seed (IDEMPOTENT)
 * =================================================
 * Seeds demo data for the accounting module:
 *   1. Runs migrate-accounting.ts first (system accounts + period)
 *   2. 5 sub-accounts under existing system accounts
 *   3. 1 draft journal (Dr Cash 5000 / Cr Revenue 5000)
 *   4. 1 posted journal (Dr AR 3000 / Cr Revenue 3000) via accountingService
 *
 * Uses findOneAndUpdate with $setOnInsert — safe to re-run.
 *
 * Prereqs: local Mongo on :27017/doctors-zone
 * Run:  npx ts-node --transpile-only src/scripts/seed-accounting-demo.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import Account from '../models/Account';
import JournalEntry from '../models/JournalEntry';
import AccountingPeriod from '../models/AccountingPeriod';
import * as accountingService from '../services/accountingService';

const MONGO_URI =
  process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';

const SEED_TAG = 'ACCT-SEED';
const SYSTEM_ACTOR = new mongoose.Types.ObjectId('000000000000000000000001');

/* ── helper: idempotent upsert ──────────────────────────────────── */
async function upsertAccount(filter: Record<string, any>, data: Record<string, any>): Promise<{ id: string; created: boolean }> {
  const r = await Account.findOneAndUpdate(
    filter,
    { $setOnInsert: data },
    { upsert: true, new: true, rawResult: true }
  );
  return { id: String(r._id), created: !!(r as any).lastErrorObject?.upserted };
}

async function main() {
  console.log(`[seed-accounting] connecting to ${MONGO_URI}`);
  await mongoose.connect(MONGO_URI);

  try {
    /* ── Run migration first ─────────────────────────────────────── */
    console.log('[seed-accounting] running migrate...');
    const migrateExitCode = await new Promise<number>((resolve) => {
      const { spawn } = require('child_process');
      const child = spawn('npx', ['ts-node', '--transpile-only', 'src/scripts/migrate-accounting.ts'], {
        cwd: process.cwd(),
        stdio: 'inherit',
        shell: true,
      });
      child.on('close', (code: number) => resolve(code ?? 1));
    });
    if (migrateExitCode !== 0) {
      console.error(`[seed-accounting] migrate exited with code ${migrateExitCode} — aborting`);
      process.exit(1);
    }

    /* ── Find parent accounts ─────────────────────────────────────── */
    const parent1100 = await Account.findOne({ code: '1100' });
    const parent1120 = await Account.findOne({ code: '1120' });
    const parent1200 = await Account.findOne({ code: '1200' });
    const parent4100 = await Account.findOne({ code: '4100' });
    const parent5100 = await Account.findOne({ code: '5100' });

    if (!parent1100 || !parent1120 || !parent1200 || !parent4100 || !parent5100) {
      console.error('[seed-accounting] ERROR: system accounts not found. Run migrate-accounting.ts first.');
      process.exit(1);
    }

    /* ════════════════════════════════════════════════════════════ */
    /* 1. SUB-ACCOUNTS                                            */
    /* ════════════════════════════════════════════════════════════ */
    console.log('▶ 1 — sub-accounts');

    const subDefs = [
      { filter: { code: '1110' }, data: { code: '1110', name: 'Reception Cash', nameAr: 'صندوق الاستقبال', type: 'asset', normalBalance: 'debit', parent: parent1100._id, level: 1, isActive: true, isSystemAccount: false, description: `${SEED_TAG} — child of Cash` } },
      { filter: { code: '1130' }, data: { code: '1130', name: 'Main Bank Account', nameAr: 'الحساب البنكي الرئيسي', type: 'asset', normalBalance: 'debit', parent: parent1120._id, level: 1, isActive: true, isSystemAccount: false, description: `${SEED_TAG} — child of Bank` } },
      { filter: { code: '1220' }, data: { code: '1220', name: 'Patient Receivables', nameAr: 'مبالغ المرضى المدينة', type: 'asset', normalBalance: 'debit', parent: parent1200._id, level: 1, isActive: true, isSystemAccount: false, description: `${SEED_TAG} — child of AR` } },
      { filter: { code: '4110' }, data: { code: '4110', name: 'Doctor Consultation', nameAr: 'استشارة طبيب', type: 'revenue', normalBalance: 'credit', parent: parent4100._id, level: 1, isActive: true, isSystemAccount: false, description: `${SEED_TAG} — child of Consultation Revenue` } },
      { filter: { code: '5110' }, data: { code: '5110', name: 'Medication Purchases - Oral', nameAr: 'مشتريات أدوية فموية', type: 'expense', normalBalance: 'debit', parent: parent5100._id, level: 1, isActive: true, isSystemAccount: false, description: `${SEED_TAG} — child of Medication Purchases` } },
    ];

    for (const def of subDefs) {
      const r = await upsertAccount(def.filter, def.data);
      console.log(`  ${def.data.code} ${def.data.name}: ${r.created ? 'CREATED' : 'EXISTS'} (${r.id})`);
    }

    /* ════════════════════════════════════════════════════════════ */
    /* 2. DRAFT JOURNAL                                           */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ 2 — draft journal (Dr Cash 5000 / Cr Revenue 5000)');

    const existingDraft = await JournalEntry.findOne({
      description: { $regex: `${SEED_TAG}.*draft` },
      status: 'draft',
    });

    if (!existingDraft) {
      try {
        const draft = await accountingService.createJournal({
          description: `${SEED_TAG} draft — Cash received for consultation`,
          entryDate: new Date(),
          sourceType: 'manual',
          eventType: 'demo_draft',
          lines: [
            { accountId: String(parent1100._id), debit: 5000, description: 'Cash received' },
            { accountId: String(parent4100._id), credit: 5000, description: 'Consultation revenue' },
          ],
          idempotencyKey: `${SEED_TAG}-draft-${new Date().getFullYear()}`,
        });
        console.log(`  DRAFT created: ${draft.journalNumber} (${draft._id})`);
      } catch (err: any) {
        console.log(`  DRAFT skipped: ${err.message?.slice(0, 80)}`);
      }
    } else {
      console.log(`  DRAFT already exists: ${existingDraft.journalNumber}`);
    }

    /* ════════════════════════════════════════════════════════════ */
    /* 3. POSTED JOURNAL                                          */
    /* ════════════════════════════════════════════════════════════ */
    console.log('\n▶ 3 — posted journal (Dr AR 3000 / Cr Revenue 3000)');

    const existingPosted = await JournalEntry.findOne({
      description: { $regex: `${SEED_TAG}.*posted` },
      status: 'posted',
    });

    if (!existingPosted) {
      try {
        const posted = await accountingService.createJournal({
          description: `${SEED_TAG} posted — AR for consultation`,
          entryDate: new Date(),
          sourceType: 'manual',
          eventType: 'demo_posted',
          lines: [
            { accountId: String(parent1200._id), debit: 3000, description: 'AR from patient' },
            { accountId: String(parent4100._id), credit: 3000, description: 'Consultation revenue' },
          ],
          idempotencyKey: `${SEED_TAG}-posted-${new Date().getFullYear()}`,
        });
        const result = await accountingService.postJournal(String(posted._id), String(SYSTEM_ACTOR));
        console.log(`  POSTED created & posted: ${result.journalNumber} (${result._id})`);
      } catch (err: any) {
        console.log(`  POSTED skipped: ${err.message?.slice(0, 80)}`);
      }
    } else {
      console.log(`  POSTED already exists: ${existingPosted.journalNumber}`);
    }

    /* ── Summary ── */
    console.log('\n[seed-accounting] DONE');
    console.log('  Sub-accounts: 5 (1110, 1130, 1220, 4110, 5110)');
    console.log('  Draft journal: 1 (Dr Cash 5000 / Cr Revenue 5000)');
    console.log('  Posted journal: 1 (Dr AR 3000 / Cr Revenue 3000)');
    process.exit(0);
  } catch (err) {
    console.error('[seed-accounting] FAILED:', err);
    process.exit(1);
  }
}

main();
