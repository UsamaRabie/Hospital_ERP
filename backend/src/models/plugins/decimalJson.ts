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

function convert(value: unknown, seen?: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;

  if (value instanceof mongoose.Types.Decimal128) return Number(value.toString());
  if (value instanceof Date) return value;
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return value;

  /* BSON values (ObjectId, Long, Binary, ...) carry their own JSON form.
     Walking them would turn an ObjectId into its raw buffer. */
  if (typeof (value as { _bsontype?: unknown })._bsontype === 'string') return value;

  const guard = seen ?? new WeakSet<object>();
  /* a payload can hold the same object twice, and a mongoose document holds
     circular internals; neither may be walked twice */
  if (guard.has(value)) return undefined;
  guard.add(value);

  /* Mongoose documents and subdocuments: take their JSON form, which applies
     the schema transforms (hidden fields, virtuals) and already converts the
     model's own decimal paths. Walking the instance itself recurses forever
     through its internal state. */
  const asDoc = value as { toJSON?: unknown; _doc?: unknown };
  if (typeof asDoc.toJSON === 'function' && typeof asDoc._doc === 'object' && asDoc._doc !== null) {
    return convert((asDoc as { toJSON: () => unknown }).toJSON(), guard);
  }

  if (Array.isArray(value)) return value.map((item) => convert(item, guard));

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = convert(v, guard);
  return out;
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
