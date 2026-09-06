import { describe, it, expect } from 'vitest';
import {
  round2,
  computeItem,
  computeInvoiceTotals,
  computeBalance,
  canTransition,
  derivePaymentStatusFrom,
  INVOICE_TRANSITIONS,
} from '../billingMath';

describe('round2', () => {
  it('rounds to two decimals', () => {
    expect(round2(10.005)).toBe(10.01);
    expect(round2(1.999)).toBe(2);
    expect(round2(0.1 + 0.2)).toBeCloseTo(0.3, 10);
    expect(round2(-5)).toBe(-5);
  });
});

describe('computeItem', () => {
  it('computes qty*price with no extras', () => {
    expect(computeItem({ quantity: 2, unitPrice: 100, discount: 0, tax: 0 })).toEqual({
      gross: 200,
      discount: 0,
      tax: 0,
      total: 200,
    });
  });

  it('applies line discount before tax', () => {
    // (350 - 50) + 45 tax = 345
    expect(computeItem({ quantity: 1, unitPrice: 350, discount: 50, tax: 45 }).total).toBe(345);
  });

  it('multiplies quantity then discounts then taxes', () => {
    // 3 * 100 = 300; -30 = 270; +27 = 297
    expect(computeItem({ quantity: 3, unitPrice: 100, discount: 30, tax: 27 }).total).toBe(297);
  });

  it('never lets discount exceed gross', () => {
    const r = computeItem({ quantity: 1, unitPrice: 50, discount: 500, tax: 0 });
    expect(r.discount).toBe(50);
    expect(r.total).toBe(0);
  });

  it('rounds fractional money', () => {
    expect(computeItem({ quantity: 1, unitPrice: 33.333, discount: 0, tax: 0 }).total).toBe(33.33);
  });
});

describe('computeInvoiceTotals', () => {
  it('sums items into subtotal/tax and adds level discount once', () => {
    const totals = computeInvoiceTotals(
      [
        { quantity: 1, unitPrice: 350, discount: 0, tax: 0 },
        { quantity: 2, unitPrice: 100, discount: 20, tax: 10 },
      ],
      50
    );
    // subtotal = 350 + 200 = 550 (gross, pre-discount) ; discounts 20+50=70 ; tax 10
    expect(totals.subtotal).toBe(550);
    expect(totals.discount).toBe(70);
    expect(totals.tax).toBe(10);
    expect(totals.total).toBe(490);
    expect(totals.items).toHaveLength(2);
  });

  it('level discount cannot push total negative', () => {
    const totals = computeInvoiceTotals([{ quantity: 1, unitPrice: 100, discount: 0, tax: 0 }], 250);
    expect(totals.discount).toBe(100);
    expect(totals.total).toBe(0);
  });

  it('handles empty items as zero invoice', () => {
    const totals = computeInvoiceTotals([], 0);
    expect(totals.subtotal).toBe(0);
    expect(totals.total).toBe(0);
  });
});

describe('computeBalance', () => {
  /* Exact arithmetic — the no-overpay guarantee comes from the atomic
     conditional update filter in paymentService, not from this helper */
  it('is total minus paid', () => {
    expect(computeBalance(500, 200)).toBe(300);
    expect(computeBalance(500, 500)).toBe(0);
  });
});

describe('invoice state machine', () => {
  it('defines legal transitions', () => {
    expect(INVOICE_TRANSITIONS.draft).toContain('issued');
    expect(INVOICE_TRANSITIONS.issued).toEqual(expect.arrayContaining(['partially_paid', 'paid', 'cancelled']));
    expect(INVOICE_TRANSITIONS.partially_paid).toContain('paid');
    expect(INVOICE_TRANSITIONS.paid).toEqual([]);
    expect(INVOICE_TRANSITIONS.cancelled).toEqual([]);
  });

  it('canTransition allows only mapped edges', () => {
    expect(canTransition('draft', 'issued')).toBe(true);
    expect(canTransition('draft', 'paid')).toBe(false);
    expect(canTransition('issued', 'draft')).toBe(false);
    expect(canTransition('cancelled', 'issued')).toBe(false);
    expect(canTransition('paid', 'cancelled')).toBe(false);
  });

  it('derivePaymentStatusFrom maps amounts correctly', () => {
    expect(derivePaymentStatusFrom(0, 500)).toBe('unpaid');
    expect(derivePaymentStatusFrom(200, 300)).toBe('partial');
    expect(derivePaymentStatusFrom(500, 0)).toBe('paid');
    /* paid 500 against an outstanding 500 → still partial until settled */
    expect(derivePaymentStatusFrom(500, 500)).toBe('partial');
  });
});
