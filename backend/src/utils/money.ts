import mongoose from 'mongoose';

/* One rounding rule for money in the whole backend.
   Values are stored as Decimal128 and compared exactly; the only rounding is
   the half-up rounding to 2 places (piasters) applied to a value that is about
   to be stored or presented. Never round an intermediate sum. */

export const MONEY_SCALE = 2;

export type Money = mongoose.Types.Decimal128;

export function toDecimal(value: number | string | mongoose.Types.Decimal128 | null | undefined): Money {
  if (value === null || value === undefined) return mongoose.Types.Decimal128.fromString('0');
  if (value instanceof mongoose.Types.Decimal128) return value;
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) throw new Error(`money: not a finite number: ${String(value)}`);
  return mongoose.Types.Decimal128.fromString(round2HalfUp(n).toFixed(MONEY_SCALE));
}

export function toNumber(value: number | string | mongoose.Types.Decimal128 | null | undefined): number {
  if (value === null || value === undefined) return 0;
  if (value instanceof mongoose.Types.Decimal128) return Number(value.toString());
  return typeof value === 'string' ? Number(value) : value;
}

/* half-up at the given number of places, without float drift at the boundary */
export function round2HalfUp(value: number, places = MONEY_SCALE): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** places;
  const scaled = Number((Math.abs(value) * factor).toFixed(6));
  const rounded = Math.round(scaled + Number.EPSILON) / factor;
  return value < 0 ? -rounded : rounded;
}

export function add(a: Money | number, b: Money | number): Money {
  return toDecimal(toNumber(toDecimal(a)) + toNumber(toDecimal(b)));
}

export function sub(a: Money | number, b: Money | number): Money {
  return toDecimal(toNumber(toDecimal(a)) - toNumber(toDecimal(b)));
}

export function mul(a: Money | number, factor: number): Money {
  return toDecimal(toNumber(toDecimal(a)) * factor);
}

/* Split an amount into n parts that sum to exactly the original: the remainder
   is spread over the first parts, one piaster each. */
export function allocate(amount: Money | number, parts: number): Money[] {
  const total = toNumber(toDecimal(amount));
  if (parts <= 0) return [];
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / parts);
  const remainder = cents - base * parts;
  return Array.from({ length: parts }, (_, i) =>
    mongoose.Types.Decimal128.fromString(((base + (i < remainder ? 1 : 0)) / 100).toFixed(MONEY_SCALE))
  );
}

export function equals(a: Money | number, b: Money | number): boolean {
  return toNumber(toDecimal(a)) === toNumber(toDecimal(b));
}
