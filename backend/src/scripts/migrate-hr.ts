/**
 * Phase 8 HR migration — IDEMPOTENT. Safe to re-run; each step skips work
 * that is already done and never mutates migrated outputs.
 *
 *  A. Backfill employeeCode (EMP-YYYY-NNNNNN via atomic counter) for legacy
 *     rows created before the counter existed (4-digit codes are KEPT).
 *  B. Distinct legacy `position` strings → JobPosition catalog + jobPosition
 *     ref on employees (read through the RAW collection because the schema
 *     no longer declares the dropped field).
 *  C. Latest embedded salary per employee → SalaryConfig.
 *  D. Monthly Salary documents → synthetic CLOSED PayrollPeriod +
 *     PayrollRecord snapshots (paid status preserved, original expense
 *     transaction linked, unpaid rows stay 'calculated').
 *
 * Run:  npx ts-node --transpile-only src/scripts/migrate-hr.ts
 */
import mongoose from 'mongoose';
import Employee from '../models/Employee';
import JobPosition from '../models/JobPosition';
import SalaryConfig from '../models/SalaryConfig';
import PayrollPeriod from '../models/PayrollPeriod';
import PayrollRecord from '../models/PayrollRecord';
import FinancialTransaction from '../models/FinancialTransaction';
import Contract from '../models/Contract';
import AttendanceRecord from '../models/AttendanceRecord';
import LeaveBalance from '../models/LeaveBalance';
import HospitalHoliday from '../models/HospitalHoliday';
import { nextEmployeeNumber, nextPayrollPeriodNumber } from '../services/counterService';
import { round2 } from '../utils/payrollMath';

const MONGO_URI =
  process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';

const LEGACY_NOTE = 'LEGACY_MIGRATION';
/* Synthetic actor for records created by the migration itself */
const SYSTEM_ACTOR = new mongoose.Types.ObjectId('000000000000000000000001');

function slugCode(text: string): string {
  const ascii = text
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return ascii.length >= 2 ? ascii.slice(0, 40) : 'POS_LEGACY';
}

async function syncIndexes() {
  /* DB-level guarantees must exist BEFORE any concurrent writes can happen */
  await Promise.all([
    Contract.syncIndexes(),
    PayrollRecord.syncIndexes(),
    PayrollPeriod.syncIndexes(),
    LeaveBalance.syncIndexes(),
    AttendanceRecord.syncIndexes(),
    HospitalHoliday.syncIndexes(),
    FinancialTransaction.syncIndexes(),
    Employee.syncIndexes(),
  ]);
  console.log('[migrate-hr] indexes synced');
}

async function backfillEmployeeCodes() {
  const col = mongoose.connection.db!.collection('employees');
  const missing = await col.find({ $or: [{ employeeCode: null }, { employeeCode: { $exists: false } }, { employeeCode: '' }] }).toArray();
  let assigned = 0;
  for (const doc of missing) {
    const code = await nextEmployeeNumber();
    await col.updateOne({ _id: doc._id }, { $set: { employeeCode: code } });
    assigned += 1;
  }
  console.log(`[migrate-hr] A: employee codes backfilled=${assigned}`);
}

async function migratePositions() {
  const col = mongoose.connection.db!.collection('employees');
  const raws = await col
    .find({ position: { $type: 'string', $ne: '' }, $or: [{ jobPosition: null }, { jobPosition: { $exists: false } }] })
    .project({ _id: 1, position: 1 })
    .toArray();

  if (raws.length === 0) {
    console.log('[migrate-hr] B: nothing to migrate (positions)');
    return;
  }

  /* One catalog entry per distinct legacy title */
  const byTitle = new Map<string, mongoose.Types.ObjectId>();
  for (const raw of raws) {
    const title = String(raw.position).trim();
    if (!title || byTitle.has(title)) continue;
    let pos = await JobPosition.findOne({ name: title });
    if (!pos) {
      let code = slugCode(title);
      if (await JobPosition.findOne({ code })) code = `${code}_${Date.now().toString(36).toUpperCase().slice(-4)}`;
      pos = await JobPosition.create({ code, name: title, active: true });
    }
    byTitle.set(title, pos._id as mongoose.Types.ObjectId);
  }

  for (const raw of raws) {
    const title = String(raw.position).trim();
    const posId = byTitle.get(title);
    if (posId) await col.updateOne({ _id: raw._id }, { $set: { jobPosition: posId } });
  }
  console.log(`[migrate-hr] B: positions catalog used=${byTitle.size} employeesLinked=${raws.length}`);
}

async function migrateSalaryConfigs() {
  const col = mongoose.connection.db!.collection('employees');
  const raws = await col.find({ salary: { $type: 'number', $gt: 0 } }).project({ _id: 1, salary: 1, joiningDate: 1 }).toArray();
  let created = 0;
  for (const raw of raws) {
    const exists = await SalaryConfig.findOne({
      employee: raw._id,
      baseSalary: round2(Number(raw.salary)),
      effectiveTo: null,
    });
    if (exists) continue;
    await SalaryConfig.create({
      employee: raw._id,
      baseSalary: round2(Number(raw.salary)),
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowances: [],
      fixedDeductions: [],
      currency: 'SAR',
      effectiveFrom: raw.joiningDate ? new Date(raw.joiningDate) : new Date(0),
      effectiveTo: null,
      notes: LEGACY_NOTE,
    });
    created += 1;
  }
  console.log(`[migrate-hr] C: salary configs created=${created} (scanned=${raws.length})`);
}

interface LegacySalary {
  _id: mongoose.Types.ObjectId;
  employee: mongoose.Types.ObjectId;
  month: number;
  year: number;
  baseAmount: number;
  bonuses?: number;
  deductions?: number;
  netAmount: number;
  paymentStatus?: string;
  paymentMethod?: string;
  paidDate?: Date;
  notes?: string;
}

async function migrateLegacySalaries() {
  const salariesCol = mongoose.connection.db!.collection('salaries');
  const legacy = (await salariesCol.find({}).toArray()) as unknown as LegacySalary[];
  if (legacy.length === 0) {
    console.log('[migrate-hr] D: no legacy salary documents');
    return;
  }

  /* Group by calendar month — one synthetic closed period per month */
  const groups = new Map<string, LegacySalary[]>();
  for (const s of legacy) {
    const key = `${s.year}-${String(s.month).padStart(2, '0')}`;
    const arr = groups.get(key) ?? [];
    arr.push(s);
    groups.set(key, arr);
  }

  for (const [key, docs] of [...groups.entries()].sort()) {
    /* Idempotency: skip months already materialized */
    const existingPeriod = await PayrollPeriod.findOne({ notes: { $regex: `${LEGACY_NOTE}:${key}` } });
    if (existingPeriod) {
      console.log(`[migrate-hr] D: period ${key} already migrated — skipped`);
      continue;
    }

    const [yStr, mStr] = key.split('-');
    const from = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
    const to = new Date(Date.UTC(Number(yStr), Number(mStr), 0));
    const periodNumber = await nextPayrollPeriodNumber();
    const period = await PayrollPeriod.create({
      periodNumber,
      from,
      to,
      status: 'closed',
      notes: `${LEGACY_NOTE}:${key}`,
      createdBy: SYSTEM_ACTOR,
    });

    let records = 0;
    let linkedTx = 0;
    for (const s of docs) {
      const bonuses = round2(Number(s.bonuses) || 0);
      const deductions = round2(Number(s.deductions) || 0);
      const tx = await FinancialTransaction.findOne({ salary: s._id });

      await PayrollRecord.updateOne(
        { payrollPeriod: period._id, employee: s.employee },
        {
          $set: {
            salarySnapshot: {
              baseSalary: round2(Number(s.baseAmount) || 0),
              housingAllowance: 0,
              transportAllowance: 0,
              otherAllowances: bonuses ? [{ code: 'bonus', label: 'مكافآت (ترحيل)', amount: bonuses }] : [],
              fixedDeductions: deductions ? [{ code: 'legacy_deduction', label: 'خصومات (ترحيل)', amount: deductions }] : [],
              currency: 'SAR',
            },
            attendanceSummary: { presentDays: 0, lateDays: 0, absentDays: 0, halfDays: 0, offAndHolidayDays: 0, workedMinutes: 0 },
            leaveSummary: { paidLeaveDays: 0, unpaidLeaveDays: 0 },
            allowances: bonuses ? [{ code: 'bonus', label: 'مكافآت (ترحيل)', amount: bonuses }] : [],
            deductions: deductions ? [{ code: 'legacy_deduction', label: 'خصومات (ترحيل)', amount: deductions }] : [],
            grossSalary: round2(Number(s.baseAmount) + bonuses),
            totalDeductions: deductions,
            netSalary: round2(Number(s.netAmount)),
            status: s.paymentStatus === 'paid' ? 'paid' : 'calculated',
            calculatedBy: SYSTEM_ACTOR,
            paidAt: s.paidDate ? new Date(s.paidDate) : undefined,
            paidBy: s.paymentStatus === 'paid' ? SYSTEM_ACTOR : undefined,
            financialTransaction: tx?._id,
          },
        },
        { upsert: true }
      );
      records += 1;
      if (tx) linkedTx += 1;
    }
    console.log(`[migrate-hr] D: ${key} → ${periodNumber} records=${records} txLinked=${linkedTx} status=closed`);
  }
}

async function main() {
  console.log(`[migrate-hr] connecting to ${MONGO_URI}`);
  await mongoose.connect(MONGO_URI);
  try {
    await syncIndexes();
    await backfillEmployeeCodes();
    await migratePositions();
    await migrateSalaryConfigs();
    await migrateLegacySalaries();
    console.log('[migrate-hr] DONE');
    process.exit(0);
  } catch (err) {
    console.error('[migrate-hr] FAILED:', err);
    process.exit(1);
  }
}

main();
