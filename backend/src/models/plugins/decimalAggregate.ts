import mongoose from 'mongoose';
import { toPlainNumbers } from './decimalJson';

/* Aggregation pipelines bypass the schema transforms, so a $sum over a
   Decimal128 money field comes back as a Decimal128 object. Every service that
   does arithmetic on a total (revenue - expenses, debit - credit) would get NaN
   from that. Convert once, at the point the pipeline resolves, so aggregate
   results look exactly like they did when the fields were doubles. The values
   are still summed by MongoDB in exact decimal; only the boundary is re-floated.
   Idempotent: numbers pass through unchanged. */
let patched = false;

export function patchAggregateResults(): void {
  if (patched) return;
  patched = true;
  const proto = mongoose.Aggregate.prototype as any;
  const originalExec = proto.exec;
  proto.exec = async function patchedExec(this: any, ...args: any[]) {
    const result = await originalExec.apply(this, args);
    return toPlainNumbers(result);
  };
}
