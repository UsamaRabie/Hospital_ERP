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
 * Usage (from backend/):
 *   npm run migrate:money                     # dry run, prints the report
 *   npm run migrate:money -- --apply          # writes
 *   npm run migrate:money -- --apply --collection=Expense
 */
import mongoose from 'mongoose';
import crypto from 'crypto';

import { round2HalfUp } from '../utils/money';
import FinancialTransaction from '../models/FinancialTransaction';
import Expense from '../models/Expense';

interface Target {
  collection: string;
  Model: mongoose.Model<any>;
  fields: string[];
}

const TARGETS: Target[] = [
  { collection: 'financialtransactions', Model: FinancialTransaction as any, fields: ['amount'] },
  { collection: 'expenses', Model: Expense as any, fields: ['amount', 'taxAmount', 'totalAmount'] },
];

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const only = args.find((a) => a.startsWith('--collection='))?.split('=')[1];

function piasters(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 100) : null;
  if (value instanceof mongoose.Types.Decimal128) return Math.round(Number(value.toString()) * 100);
  // raw BSON decimal from the driver
  if (typeof value === 'object' && value !== null && '_bsontype' in (value as any)) {
    return Math.round(Number(String(value)) * 100);
  }
  return null;
}

function money(value: number): string {
  return (value / 100).toFixed(2);
}

function checksum(rows: Array<{ _id: unknown; value: unknown }>): string {
  const lines = rows
    .map((r) => {
      const p = piasters(r.value);
      return `${String(r._id)}=${p === null ? 'null' : money(p)}`;
    })
    .sort();
  return crypto.createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
}

interface FieldReport {
  collection: string;
  field: string;
  docs: number;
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
  const before = await col.find({}, { projection: { [field]: 1 } }).toArray();
  const rowsBefore = before.map((d: any) => ({ _id: d._id, value: d[field] }));

  let converted = 0;
  let alreadyDecimal = 0;
  let missing = 0;
  let sumP = 0;
  const toConvert: Array<{ id: any; value: number }> = [];

  for (const row of rowsBefore) {
    const p = piasters(row.value);
    if (p === null) {
      missing += 1;
      continue;
    }
    sumP += p;
    if (typeof row.value === 'number') {
      toConvert.push({ id: row._id, value: row.value });
    } else {
      alreadyDecimal += 1;
    }
  }

  if (apply && toConvert.length > 0) {
    for (const item of toConvert) {
      const exact = round2HalfUp(item.value).toFixed(2);
      await col.updateOne(
        { _id: item.id },
        { $set: { [field]: mongoose.Types.Decimal128.fromString(exact) } }
      );
      converted += 1;
    }
  }

  const after = apply
    ? await col.find({}, { projection: { [field]: 1 } }).toArray()
    : before;
  const rowsAfter = after.map((d: any) => ({ _id: d._id, value: d[field] }));

  let sumAfterP = 0;
  for (const row of rowsAfter) {
    const p = piasters(row.value);
    if (p !== null) sumAfterP += p;
  }

  const checksumBefore = checksum(rowsBefore);
  const checksumAfter = checksum(rowsAfter);

  return {
    collection: target.collection,
    field,
    docs: rowsBefore.length,
    converted: apply ? converted : toConvert.length,
    alreadyDecimal,
    missing,
    sumBefore: money(sumP),
    sumAfter: money(sumAfterP),
    checksumBefore,
    checksumAfter,
    valuesUnchanged: checksumBefore === checksumAfter,
  };
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required');
    process.exit(1);
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

  const targets = only ? TARGETS.filter((t) => t.collection === only) : TARGETS;
  if (targets.length === 0) {
    console.error(`unknown collection: ${only}. Known: ${TARGETS.map((t) => t.collection).join(', ')}`);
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
  console.log('collection.field                        docs  toConvert  decimal  sumBefore      sumAfter       checksum before -> after  same');
  let ok = true;
  for (const r of reports) {
    if (!r.valuesUnchanged || r.sumBefore !== r.sumAfter) ok = false;
    console.log(
      [
        `${r.collection}.${r.field}`.padEnd(38),
        String(r.docs).padStart(5),
        String(r.converted).padStart(10),
        String(r.alreadyDecimal).padStart(8),
        r.sumBefore.padStart(14),
        r.sumAfter.padStart(14),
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

  await mongoose.disconnect();
  if (!ok) {
    console.error('CHECKSUM MISMATCH: values changed during conversion. Do not proceed.');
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
