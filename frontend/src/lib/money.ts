/* Money arithmetic for previews only. The stored total is always the server's:
   invoiceService and procurementService recompute it from the line data. This
   mirrors backend/src/utils/money.ts round2HalfUp so a preview cannot drift
   from what the server will store. Never use this for anything the API already
   returns. */

export function round2HalfUp(value: number, places = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** places;
  const scaled = Number((Math.abs(value) * factor).toFixed(6));
  const rounded = Math.round(scaled + Number.EPSILON) / factor;
  return value < 0 ? -rounded : rounded;
}

export function previewTotal(amount: number): number {
  return round2HalfUp(amount);
}
