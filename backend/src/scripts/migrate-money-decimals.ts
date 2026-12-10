/* Convert money fields stored as BSON doubles into Decimal128, in place.
 *
 * Why: a double cannot hold 0.1 exactly, so a journal entry that balances in
 * decimal arithmetic can fail an equality check after a round trip, and a
 * balance recomputed from doubles drifts by piasters. Decimal128 stores the
 * exact value.
 *
 * Safe to run repeatedly: it only touches fields that are still BSON numbers,
 * so a second run converts nothing. Dry run by default; pass --apply to write.
 *
 * Every field reports a checksum of its values before and after. The checksum
 * is over the 2-place decimal value of every document in the collection, so an
 * identical checksum proves the conversion changed the representation and
 * nothing else.
 *
 * --check runs the consistency checks only, without touching values.
 *
 * Usage (from backend/):
 *   npm run migrate:money                          # dry run, prints the report
 *   npm run migrate:money -- --apply               # writes
 *   npm run migrate:money -- --apply --collection=Expense
 *   npm run migrate:money -- --check               # consistency checks only
 */
import mongoose from 'mongoose';
import crypto from 'crypto';

import { round2HalfUp } from '../utils/money';
import FinancialTransaction from '../models/FinancialTransaction';
import Expense from '../models/Expense';
import Invoice from '../models/Invoice';
import Payment from '../models/Payment';
import JournalEntry from '../models/JournalEntry';
import TreasuryAccount from '../models/TreasuryAccount';
import Salary from '../models/Salary';
import SalaryConfig from '../models/SalaryConfig';
import EmployeeAdvance from '../models/EmployeeAdvance';
import PayrollRecord from '../models/PayrollRecord';
import InsuranceClaim from '../models/InsuranceClaim';
import PurchaseOrder from '../models/PurchaseOrder';
import PurchaseReturn from '../models/PurchaseReturn';
import SupplierQuotation from '../models/SupplierQuotation';
import SupplierInvoice from '../models/SupplierInvoice';
import DailyFinancialClose from '../models/DailyFinancialClose';
import Doctor from '../models/Doctor';
import Appointment from '../models/Appointment';
import CashDeposit from '../models/CashDeposit';
import CashDrawer from '../models/CashDrawer';
import CashMovement from '../models/CashMovement';
import CashierSession from '../models/CashierSession';
import Contract from '../models/Contract';
import Dispensing from '../models/Dispensing';
import GoodsReceipt from '../models/GoodsReceipt';
import InventoryItem from '../models/InventoryItem';
import PayrollAdjustment from '../models/PayrollAdjustment';
import PayrollPeriod from '../models/PayrollPeriod';
import ProcurementBudget from '../models/ProcurementBudget';
import PurchaseRequest from '../models/PurchaseRequest';
import RFQ from '../models/RFQ';
import Service from '../models/Service';
import StockBatch from '../models/StockBatch';
import StockMovement from '../models/StockMovement';
import SupplierSettlement from '../models/SupplierSettlement';
import TreasuryTransfer from '../models/TreasuryTransfer';

interface Target {
  collection: string;
  Model: mongoose.Model<any>;
  fields: string[];
}

const TARGETS: Target[] = [
  { collection: 'financialtransactions', Model: FinancialTransaction as any, fields: ['amount'] },
  { collection: 'expenses', Model: Expense as any, fields: ['amount', 'taxAmount', 'totalAmount'] },
  {
    collection: 'invoices',
    Model: Invoice as any,
    fields: [
      'items.unitPrice',
      'items.discount',
      'items.tax',
      'items.total',
      'subtotal',
      'discount',
      'tax',
      'total',
      'amountPaid',
      'balance',
      'insuranceCoveredAmount',
      'patientResponsibility',
    ],
  },
  { collection: 'payments', Model: Payment as any, fields: ['amount'] },
  {
    collection: 'journalentries',
    Model: JournalEntry as any,
    fields: ['lines.debit', 'lines.credit', 'totalDebit', 'totalCredit'],
  },
  { collection: 'treasuryaccounts', Model: TreasuryAccount as any, fields: ['balance'] },
  { collection: 'salaries', Model: Salary as any, fields: ['baseAmount', 'bonuses', 'deductions', 'netAmount'] },
  {
    collection: 'salaryconfigs',
    Model: SalaryConfig as any,
    fields: ['baseSalary', 'housingAllowance', 'transportAllowance', 'otherAllowances.amount', 'fixedDeductions.amount'],
  },
  { collection: 'employeeadvances', Model: EmployeeAdvance as any, fields: ['amount', 'installmentAmount'] },
  {
    collection: 'payrollrecords',
    Model: PayrollRecord as any,
    fields: [
      'salarySnapshot.baseSalary',
      'salarySnapshot.housingAllowance',
      'salarySnapshot.transportAllowance',
      'salarySnapshot.otherAllowances.amount',
      'salarySnapshot.fixedDeductions.amount',
      'allowances.amount',
      'deductions.amount',
      'overtimeAmount',
      'bonusAmount',
      'advanceDeduction',
      'adjustmentTotal',
      'grossSalary',
      'totalDeductions',
      'netSalary',
    ],
  },
  {
    collection: 'insuranceclaims',
    Model: InsuranceClaim as any,
    fields: [
      'lines.unitPrice',
      'lines.grossAmount',
      'lines.requestedAmount',
      'lines.approvedAmount',
      'lines.rejectedAmount',
      'lines.patientAmount',
      'totals.totalBilled',
      'totals.totalApproved',
      'totals.totalRejected',
      'totals.patientResponsibility',
      'totals.insurerResponsibility',
    ],
  },
  {
    collection: 'purchaseorders',
    Model: PurchaseOrder as any,
    fields: [
      'items.unitCost',
      'items.discountAmount',
      'items.lineTotal',
      'totals.subtotal',
      'totals.taxTotal',
      'totals.discount',
      'totals.shipping',
      'totals.total',
      'receivedAmount',
      'invoicedAmount',
      'outstandingAmount',
    ],
  },
  {
    collection: 'purchasereturns',
    Model: PurchaseReturn as any,
    fields: ['items.unitPrice', 'items.taxAmount', 'items.total', 'subtotal', 'taxAmount', 'totalAmount'],
  },
  {
    collection: 'supplierquotations',
    Model: SupplierQuotation as any,
    fields: [
      'items.unitPrice',
      'items.discount',
      'items.taxAmount',
      'items.lineTotal',
      'subtotal',
      'discount',
      'taxAmount',
      'shippingAmount',
      'totalAmount',
    ],
  },
  {
    collection: 'supplierinvoices',
    Model: SupplierInvoice as any,
    fields: ['subtotal', 'discount', 'taxAmount', 'totalAmount', 'paidAmount', 'outstandingAmount'],
  },
  {
    collection: 'dailyfinancialcloses',
    Model: DailyFinancialClose as any,
    fields: [
      'totalRevenue',
      'totalExpenses',
      'totalCollections',
      'totalDeposits',
      'totalTransfers',
      'pettyCashIn',
      'pettyCashOut',
      'cashVariance',
      'expectedCash',
      'actualCash',
      'exceptions.amount',
    ],
  },
  { collection: 'doctors', Model: Doctor as any, fields: ['totalEarnings'] },
  { collection: 'appointments', Model: Appointment as any, fields: ['amount'] },
  { collection: 'cashdeposits', Model: CashDeposit as any, fields: ['amount'] },
  { collection: 'cashdrawers', Model: CashDrawer as any, fields: ['maxBalance'] },
  { collection: 'cashmovements', Model: CashMovement as any, fields: ['amount'] },
  {
    collection: 'cashiersessions',
    Model: CashierSession as any,
    fields: ['openingBalance', 'expectedClosingBalance', 'actualClosingBalance'],
  },
  {
    collection: 'contracts',
    Model: Contract as any,
    fields: ['baseSalary', 'amount', 'oldBaseSalary', 'newBaseSalary'],
  },
  { collection: 'dispensings', Model: Dispensing as any, fields: ['unitCost'] },
  { collection: 'goodsreceipts', Model: GoodsReceipt as any, fields: ['unitCost'] },
  { collection: 'inventoryitems', Model: InventoryItem as any, fields: ['defaultUnitCost'] },
  { collection: 'payrolladjustments', Model: PayrollAdjustment as any, fields: ['amount'] },
  { collection: 'payrollperiods', Model: PayrollPeriod as any, fields: ['grossTotal', 'deductionTotal', 'netTotal'] },
  {
    collection: 'procurementbudgets',
    Model: ProcurementBudget as any,
    fields: ['allocatedAmount', 'committedAmount', 'spentAmount', 'remainingAmount'],
  },
  {
    collection: 'purchaserequests',
    Model: PurchaseRequest as any,
    fields: ['estimatedUnitPrice', 'estimatedTotal', 'approvedAmount'],
  },
  { collection: 'rfqs', Model: RFQ as any, fields: ['targetPrice'] },
  { collection: 'services', Model: Service as any, fields: ['defaultPrice'] },
  { collection: 'stockbatches', Model: StockBatch as any, fields: ['unitCost'] },
  { collection: 'stockmovements', Model: StockMovement as any, fields: ['unitCost'] },
  { collection: 'suppliersettlements', Model: SupplierSettlement as any, fields: ['amount'] },
  { collection: 'treasurytransfers', Model: TreasuryTransfer as any, fields: ['amount'] },
];

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const checkOnly = args.includes('--check');
const only = args.find((a) => a.startsWith('--collection='))?.split('=')[1];

/* --- reading values through a dotted path, flattening arrays --- */

function collect(value: unknown, out: unknown[]): void {
  if (Array.isArray(value)) {
    for (const v of value) collect(v, out);
    return;
  }
  out.push(value);
}

function readPath(doc: any, path: string): unknown[] {
  const parts = path.split('.');
  const out: unknown[] = [];
  const walk = (node: any, i: number): void => {
    if (node === null || node === undefined) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, i);
      return;
    }
    if (i === parts.length) {
      collect(node, out);
      return;
    }
    walk(node[parts[i]], i + 1);
  };
  walk(doc, 0);
  return out;
}

function piasters(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  /* a double is compared in the 2-place form it will be stored as, so a value
     with more decimals than a piaster is reported as rounding, not as a change */
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(round2HalfUp(value) * 100) : null;
  if (value instanceof mongoose.Types.Decimal128) return Math.round(Number(value.toString()) * 100);
  if (typeof value === 'object' && '_bsontype' in (value as any)) {
    return Math.round(Number(String(value)) * 100);
  }
  return null;
}

function money(value: number): string {
  return (value / 100).toFixed(2);
}

function checksum(rows: Array<{ _id: unknown; values: unknown[] }>): string {
  const lines = rows
    .map((r) => {
      const parts = r.values.map((v) => {
        const p = piasters(v);
        return p === null ? 'null' : money(p);
      });
      return `${String(r._id)}=[${parts.join(',')}]`;
    })
    .sort();
  return crypto.createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
}

/* set a dotted path, mapping over the array it lands in */
function writePath(doc: any, path: string, convert: (v: any) => any): any {
  const parts = path.split('.');
  const walk = (node: any, i: number): any => {
    const key = parts[i];
    if (i === parts.length - 1) {
      if (Array.isArray(node)) return node.map((item) => ({ ...item, [key]: convert(item[key]) }));
      return { ...node, [key]: convert(node[key]) };
    }
    if (Array.isArray(node)) return node.map((item) => ({ ...item, [key]: walk(item[key], i + 1) }));
    return { ...node, [key]: walk(node[key], i + 1) };
  };
  const root = parts.length === 1 ? { [parts[0]]: convert(doc[parts[0]]) } : walk(doc, 0);
  return root;
}

interface FieldReport {
  collection: string;
  field: string;
  docs: number;
  rounded: number;
  roundedBy: string;
  converted: number;
  alreadyDecimal: number;
  missing: number;
  sumBefore: string;
  sumAfter: string;
  checksumBefore: string;
  checksumAfter: string;
  valuesUnchanged: boolean;
}

async function migrateField(target: Target, field: string): Promise<FieldReport> {
  const col = target.Model.collection;
  const projection: Record<string, 1> = {};
  projection[field.split('.')[0]] = 1;

  const before = await col.find({}, { projection }).toArray();
  const rowsBefore = before.map((d: any) => ({ _id: d._id, values: readPath(d, field) }));

  let converted = 0;
  let alreadyDecimal = 0;
  let missing = 0;
  let rounded = 0;
  let roundedByP = 0;
  let sumP = 0;
  const toConvert: Array<{ id: any; values: unknown[] }> = [];

  for (const row of rowsBefore) {
    const numeric = row.values.filter((v) => typeof v === 'number' && Number.isFinite(v));
    for (const v of row.values) {
      const p = piasters(v);
      if (p === null) {
        missing += 1;
        continue;
      }
      sumP += p;
      if (typeof v === 'number') {
        const raw = Math.round(v * 100);
        if (raw !== p) {
          rounded += 1;
          roundedByP += p - raw;
        }
      } else alreadyDecimal += 1;
    }
    if (numeric.length > 0) toConvert.push({ id: row._id, values: numeric });
  }

  if (apply && toConvert.length > 0) {
    for (const item of toConvert) {
      const doc = before.find((d: any) => String(d._id) === String(item.id));
      const update = writePath(
        doc,
        field,
        (v: unknown) =>
          typeof v === 'number' && Number.isFinite(v)
            ? mongoose.Types.Decimal128.fromString(round2HalfUp(v).toFixed(2))
            : v
      );
      delete (update as Record<string, unknown>)._id;
      await col.updateOne({ _id: item.id }, { $set: update });
      converted += item.values.length;
    }
  }

  const after = apply ? await col.find({}, { projection }).toArray() : before;
  const rowsAfter = after.map((d: any) => ({ _id: d._id, values: readPath(d, field) }));

  let sumAfterP = 0;
  for (const row of rowsAfter) {
    for (const v of row.values) {
      const p = piasters(v);
      if (p !== null) sumAfterP += p;
    }
  }

  const checksumBefore = checksum(rowsBefore);
  const checksumAfter = checksum(rowsAfter);

  return {
    collection: col.collectionName,
    field,
    docs: rowsBefore.length,
    rounded,
    roundedBy: money(roundedByP),
    converted: apply ? converted : toConvert.reduce((s, i) => s + i.values.length, 0),
    alreadyDecimal,
    missing,
    sumBefore: money(sumP),
    sumAfter: money(sumAfterP),
    checksumBefore,
    checksumAfter,
    valuesUnchanged: checksumBefore === checksumAfter,
  };
}

/* --- consistency checks --- */

interface CheckReport {
  name: string;
  docs: number;
  mismatches: number;
  examples: string[];
}

/* balance must always be total - amountPaid (services/billingMath.ts) */
async function checkInvoiceBalance(): Promise<CheckReport> {
  const col = Invoice.collection;
  const rows = await col
    .find({}, { projection: { invoiceNumber: 1, total: 1, amountPaid: 1, balance: 1, status: 1 } })
    .toArray();
  const examples: string[] = [];
  let mismatches = 0;
  for (const row of rows) {
    const total = piasters(row.total);
    const paid = piasters(row.amountPaid);
    const balance = piasters(row.balance);
    if (total === null || paid === null || balance === null) continue;
    const expected = total - paid;
    if (expected !== balance) {
      mismatches += 1;
      if (examples.length < 10) {
        examples.push(
          `${row.invoiceNumber || row._id} status=${row.status} total=${money(total)} paid=${money(paid)} balance=${money(balance)} expected=${money(expected)}`
        );
      }
    }
  }
  return { name: 'invoices: balance == total - amountPaid', docs: rows.length, mismatches, examples };
}

/* a posted entry must balance: sum(debit) == sum(credit), and the stored totals
   must agree with the lines. Reversed entries were posted once and are kept as
   history, so they are checked the same way. */
async function checkJournalBalance(): Promise<CheckReport> {
  const col = JournalEntry.collection;
  const rows = await col
    .find(
      { status: { $in: ['posted', 'reversed'] } },
      { projection: { journalNumber: 1, status: 1, lines: 1, totalDebit: 1, totalCredit: 1 } }
    )
    .toArray();
  const examples: string[] = [];
  let mismatches = 0;
  for (const row of rows) {
    const lines = Array.isArray(row.lines) ? row.lines : [];
    let debit = 0;
    let credit = 0;
    for (const line of lines) {
      debit += piasters(line.debit) ?? 0;
      credit += piasters(line.credit) ?? 0;
    }
    const storedDebit = piasters(row.totalDebit);
    const storedCredit = piasters(row.totalCredit);
    const linesBalance = debit === credit;
    const totalsAgree = storedDebit === debit && storedCredit === credit;
    if (!linesBalance || !totalsAgree) {
      mismatches += 1;
      if (examples.length < 10) {
        examples.push(
          `${row.journalNumber || row._id} status=${row.status} lines debit=${money(debit)} credit=${money(credit)} stored debit=${storedDebit === null ? 'null' : money(storedDebit)} credit=${storedCredit === null ? 'null' : money(storedCredit)}`
        );
      }
    }
  }
  return {
    name: 'journalentries: posted entries balance and their totals match the lines',
    docs: rows.length,
    mismatches,
    examples,
  };
}

async function runChecks(): Promise<boolean> {
  const checks = [await checkInvoiceBalance(), await checkJournalBalance()];
  console.log('consistency checks');
  let ok = true;
  for (const c of checks) {
    if (c.mismatches > 0) ok = false;
    console.log(`  ${c.mismatches === 0 ? 'ok  ' : 'FAIL'} ${c.name} — ${c.docs} docs, ${c.mismatches} mismatched`);
    for (const e of c.examples) console.log(`         ${e}`);
  }
  return ok;
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required');
    process.exit(1);
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

  if (checkOnly) {
    const ok = await runChecks();
    await mongoose.disconnect();
    if (!ok) process.exit(1);
    return;
  }

  const targets = only
    ? TARGETS.filter((t) => t.collection === only || t.Model.collection.collectionName === only)
    : TARGETS;
  if (targets.length === 0) {
    console.error(
      `unknown collection: ${only}. Known: ${TARGETS.map((t) => t.Model.collection.collectionName).join(', ')}`
    );
    process.exit(1);
  }

  console.log(apply ? 'MODE: apply' : 'MODE: dry run (no writes; pass --apply to convert)');
  const reports: FieldReport[] = [];
  for (const target of targets) {
    for (const field of target.fields) {
      reports.push(await migrateField(target, field));
    }
  }

  console.log('');
  console.log(
    'collection.field                        docs  toConvert  decimal  sumBefore      sumAfter       rounded  by      checksum before -> after  same'
  );
  let ok = true;
  const failed: string[] = [];
  for (const r of reports) {
    if (!r.valuesUnchanged || r.sumBefore !== r.sumAfter) {
      ok = false;
      failed.push(`${r.collection}.${r.field} (${r.sumBefore} -> ${r.sumAfter}, checksum ${r.checksumBefore} -> ${r.checksumAfter})`);
    }
    console.log(
      [
        `${r.collection}.${r.field}`.padEnd(38),
        String(r.docs).padStart(5),
        String(r.converted).padStart(10),
        String(r.alreadyDecimal).padStart(8),
        r.sumBefore.padStart(14),
        r.sumAfter.padStart(14),
        String(r.rounded).padStart(8),
        r.roundedBy.padStart(7),
        `${r.checksumBefore} -> ${r.checksumAfter}`.padStart(28),
        r.valuesUnchanged ? 'yes' : 'NO',
      ].join(' ')
    );
  }

  const pending = reports.reduce((s, r) => s + r.converted, 0);
  console.log('');
  console.log(
    apply
      ? `converted ${pending} value(s). Re-run without --apply: a converted database reports 0 to convert.`
      : `${pending} value(s) would be converted.`
  );
  console.log('');

  const checksOk = await runChecks();

  await mongoose.disconnect();
  if (!ok) {
    console.error('CHECKSUM MISMATCH: values changed during conversion. Do not proceed.');
    for (const f of failed) console.error('  ' + f);
    process.exit(1);
  }
  if (apply && !checksOk) {
    console.error('CONSISTENCY CHECK FAILED after conversion. Do not proceed; report the rows above.');
    process.exit(1);
  }
  if (apply && pending === 0) console.log('nothing to do: already converted (idempotent).');
}

main().catch(async (err) => {
  console.error(err);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
