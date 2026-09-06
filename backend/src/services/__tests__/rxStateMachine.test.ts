import { describe, it, expect } from 'vitest';
import {
  PRESCRIPTION_TRANSITIONS,
  canTransition,
  assertTransition,
  statusAfterDispense,
  statusAfterRestore,
  statusLabel,
} from '../prescriptionStateMachine';
import { AppError } from '../invoiceService';

/* Exhaustive state-machine matrix — pure, no DB. */

const ALL: Array<'draft' | 'issued' | 'partially_dispensed' | 'dispensed' | 'cancelled'> = [
  'draft',
  'issued',
  'partially_dispensed',
  'dispensed',
  'cancelled',
];

const EXPECTED_LEGAL: string[] = [
  'draft->issued',
  'draft->cancelled',
  'issued->partially_dispensed',
  'issued->dispensed',
  'issued->cancelled',
  'partially_dispensed->dispensed',
  'partially_dispensed->cancelled',
];

describe('prescription state machine', () => {
  it('allows exactly the seven legal transitions', () => {
    const legal: string[] = [];
    for (const from of ALL) {
      for (const to of ALL) {
        if (canTransition(from, to)) legal.push(`${from}->${to}`);
      }
    }
    expect(legal.sort()).toEqual([...EXPECTED_LEGAL].sort());
  });

  it('matches the declared transition table', () => {
    expect(PRESCRIPTION_TRANSITIONS.draft.sort()).toEqual(['cancelled', 'issued'].sort());
    expect(PRESCRIPTION_TRANSITIONS.issued.sort()).toEqual(
      ['cancelled', 'dispensed', 'partially_dispensed'].sort()
    );
    expect(PRESCRIPTION_TRANSITIONS.partially_dispensed.sort()).toEqual(
      ['cancelled', 'dispensed'].sort()
    );
  });

  it('treats dispensed as terminal (no exits)', () => {
    for (const to of ALL) expect(canTransition('dispensed', to)).toBe(false);
  });

  it('treats cancelled as terminal (no exits)', () => {
    for (const to of ALL) expect(canTransition('cancelled', to)).toBe(false);
  });

  it('rejects skipping the machine (draft straight to dispensed states)', () => {
    expect(canTransition('draft', 'partially_dispensed')).toBe(false);
    expect(canTransition('draft', 'dispensed')).toBe(false);
  });

  it('rejects going backwards to draft', () => {
    for (const from of ['issued', 'partially_dispensed', 'dispensed'] as const) {
      expect(canTransition(from, 'draft')).toBe(false);
    }
  });

  it('rejects self-transitions', () => {
    for (const s of ALL) expect(canTransition(s, s)).toBe(false);
  });

  it('assertTransition throws 409 AppError with stable code for illegal moves', () => {
    try {
      assertTransition('dispensed', 'cancelled');
      throw new Error('should have thrown');
    } catch (e: any) {
      expect(e).toBeInstanceOf(AppError);
      expect(e.statusCode).toBe(409);
      expect(e.code).toBe('INVALID_STATUS_TRANSITION');
    }
  });

  it('assertTransition accepts custom error codes', () => {
    try {
      assertTransition('draft', 'dispensed');
      throw new Error('should have thrown');
    } catch (e: any) {
      expect(e.code).toBe('INVALID_STATUS_TRANSITION');
    }
  });

  it('assertTransition does NOT throw for legal moves', () => {
    expect(() => assertTransition('issued', 'partially_dispensed')).not.toThrow();
    expect(() => assertTransition('partially_dispensed', 'dispensed')).not.toThrow();
    expect(() => assertTransition('draft', 'cancelled')).not.toThrow();
  });

  describe('statusAfterDispense', () => {
    it('returns dispensed when every item is exhausted', () => {
      expect(statusAfterDispense([0, 0])).toBe('dispensed');
      expect(statusAfterDispense([0])).toBe('dispensed');
    });

    it('returns partially_dispensed when anything remains', () => {
      expect(statusAfterDispense([0, 3])).toBe('partially_dispensed');
      expect(statusAfterDispense([7])).toBe('partially_dispensed');
    });

    it('returns dispensed for an empty item list (defensive)', () => {
      expect(statusAfterDispense([])).toBe('dispensed');
    });
  });

  describe('statusAfterRestore', () => {
    it('reverts to issued when nothing ended up dispensed', () => {
      expect(statusAfterRestore([5, 2], [5, 2])).toBe('issued');
    });

    it('stays partially_dispensed when some units remain consumed', () => {
      expect(statusAfterRestore([5, 2], [3, 2])).toBe('partially_dispensed');
      expect(statusAfterRestore([4], [1])).toBe('partially_dispensed');
    });
  });

  it('labels statuses in Arabic for messages', () => {
    expect(statusLabel('draft')).toBe('مسودة');
    expect(statusLabel('issued')).toBe('صادرة');
    expect(statusLabel('partially_dispensed')).toBe('مصروفة جزئيًا');
    expect(statusLabel('dispensed')).toBe('مصروفة بالكامل');
    expect(statusLabel('cancelled')).toBe('ملغاة');
    expect(statusLabel('unknown')).toBe('unknown');
  });
});
