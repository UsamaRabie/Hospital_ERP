import { Schema } from 'mongoose';
import mongoose from 'mongoose';

/* Mongoose serialises Decimal128 as { $numberDecimal: '1.23' }, which would
   change every API response shape and break the frontend formatters. This
   transform emits plain numbers for decimal paths, so the wire format stays
   what it is today. The exact value lives in the database; only the boundary
   is re-floated, for display. */

/* Also used at the response boundary: aggregation pipelines return plain
   objects, which bypass the schema transforms, so a $sum over Decimal128 comes
   back as { $numberDecimal }. Converting the whole body once keeps every
   response shape a number, wherever the value came from. */
export function toPlainNumbers(value: unknown): unknown {
  return convert(value);
}

function convert(value: unknown): unknown {
  if (value instanceof mongoose.Types.Decimal128) return Number(value.toString());
  if (Array.isArray(value)) return value.map(convert);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = convert(v);
    return out;
  }
  return value;
}

export function decimalJson(schema: Schema): void {
  const existingJson = (schema.options.toJSON || {}) as { transform?: unknown };
  const existingObject = (schema.options.toObject || {}) as { transform?: unknown };
  const call = (t: unknown, doc: any, ret: any, opts: any) => (typeof t === 'function' ? (t as any)(doc, ret, opts) : ret);
  schema.set('toJSON', {
    ...existingJson,
    transform: (doc: any, ret: any, opts: any) => convert(call(existingJson.transform, doc, ret, opts)),
  });
  schema.set('toObject', {
    ...existingObject,
    transform: (doc: any, ret: any, opts: any) => convert(call(existingObject.transform, doc, ret, opts)),
  });
}
