import { AppError } from './invoiceService';
import { PrescriptionStatus } from '../models/Prescription';

/* Pure prescription state machine — exhaustively unit-tested.
   No DB access, no side effects. */

export const PRESCRIPTION_TRANSITIONS: Record<PrescriptionStatus, PrescriptionStatus[]> = {
  draft: ['issued', 'cancelled'],
  issued: ['partially_dispensed', 'dispensed', 'cancelled'],
  partially_dispensed: ['dispensed', 'cancelled'],
  /* Terminal states */
  dispensed: [],
  cancelled: [],
};

export const DISPENSABLE_STATUSES: PrescriptionStatus[] = ['issued', 'partially_dispensed'];

export function canTransition(from: PrescriptionStatus, to: PrescriptionStatus): boolean {
  return PRESCRIPTION_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(
  from: PrescriptionStatus,
  to: PrescriptionStatus,
  code = 'INVALID_STATUS_TRANSITION'
): void {
  if (!canTransition(from, to)) {
    throw new AppError(
      409,
      `لا يمكن تغيير حالة الوصفة من "${statusLabel(from)}" إلى "${statusLabel(to)}"`,
      code
    );
  }
}

/** Status derived after applying dispense quantities against remaining counters. */
export function statusAfterDispense(remainingQuantities: number[]): PrescriptionStatus {
  if (remainingQuantities.length === 0 || remainingQuantities.every((r) => r <= 0)) {
    return 'dispensed';
  }
  return 'partially_dispensed';
}

/** Status after restoring quantities (dispensing cancellation). */
export function statusAfterRestore(quantities: number[], remainings: number[]): PrescriptionStatus {
  const noneDispensed = quantities.every((q, i) => q - remainings[i] <= 0);
  if (noneDispensed) return 'issued';
  return 'partially_dispensed';
}

export function statusLabel(status: PrescriptionStatus | string): string {
  switch (status) {
    case 'draft':
      return 'مسودة';
    case 'issued':
      return 'صادرة';
    case 'partially_dispensed':
      return 'مصروفة جزئيًا';
    case 'dispensed':
      return 'مصروفة بالكامل';
    case 'cancelled':
      return 'ملغاة';
    default:
      return String(status);
  }
}
