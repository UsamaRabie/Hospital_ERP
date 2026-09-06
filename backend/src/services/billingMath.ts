/* Pure billing calculations — no I/O, fully unit-testable.
   Money is stored as decimal numbers rounded to 2 places.
   Formula (documented contract for the whole billing domain):
     lineGross = round2(quantity × unitPrice)
     lineNet   = round2(lineGross − lineDiscount + lineTax)
     subtotal  = Σ lineGross
     discount  = Σ lineDiscounts + invoiceLevelDiscount
     tax       = Σ lineTaxes
     total     = round2(subtotal − discount + tax)
     balance   = total − amountPaid                          */

export interface RawItemInput {
  quantity: number;
  unitPrice: number;
  discount?: number;
  tax?: number;
}

export interface ComputedItem {
  gross: number;
  discount: number;
  tax: number;
  total: number;
}

export interface InvoiceTotals {
  items: ComputedItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeItem(item: RawItemInput): ComputedItem {
  const gross = round2(item.quantity * item.unitPrice);
  const discount = Math.min(round2(item.discount || 0), gross);
  const tax = round2(item.tax || 0);
  return { gross, discount, tax, total: round2(gross - discount + tax) };
}

export function computeInvoiceTotals(items: RawItemInput[], invoiceDiscount = 0): InvoiceTotals {
  const computed = items.map(computeItem);
  const subtotal = round2(computed.reduce((s, i) => s + i.gross, 0));
  const itemDiscounts = round2(computed.reduce((s, i) => s + i.discount, 0));
  const tax = round2(computed.reduce((s, i) => s + i.tax, 0));
  /* Level discount can never exceed the post-line-discount base */
  const levelDiscount = Math.max(Math.min(round2(invoiceDiscount || 0), subtotal - itemDiscounts), 0);
  const discount = round2(itemDiscounts + levelDiscount);
  const total = round2(subtotal - discount + tax);
  return { items: computed, subtotal, discount, tax, total };
}

export function computeBalance(total: number, amountPaid: number): number {
  return round2(total - amountPaid);
}

/* Explicit lifecycle — the ONLY legal status transitions in the system */
export const INVOICE_TRANSITIONS: Record<string, string[]> = {
  draft: ['issued'],
  issued: ['partially_paid', 'paid', 'cancelled'],
  partially_paid: ['paid'],
  paid: [],
  cancelled: [],
};

export function canTransition(from: string, to: string): boolean {
  return (INVOICE_TRANSITIONS[from] || []).includes(to);
}

/* paymentStatus is always DERIVED from money state — never client-supplied */
export function derivePaymentStatus(balance: number): 'unpaid' | 'partial' | 'paid' {
  if (balance <= 0) return 'paid';
  /* caller knows amountPaid; partial vs unpaid resolved by service layer */
  return 'partial';
}

export function derivePaymentStatusFrom(amountPaid: number, balance: number): 'unpaid' | 'partial' | 'paid' {
  if (balance <= 0) return 'paid';
  return amountPaid > 0 ? 'partial' : 'unpaid';
}
