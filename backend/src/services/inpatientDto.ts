import { PERMISSIONS } from '../constants/permissions';

/* Phase 16 — Inpatient actor context + DTO visibility.
 *
 * Clinical roles (doctor, nurse) NEVER receive INPATIENT_BILLING_VIEW /
 * INPATIENT_ANALYTICS_VIEW. The service layer re-checks the actor here so a
 * permission leak can never expose financial rows — money / insurance-cost
 * fields are stripped before a chart is returned to a clinical-only caller.
 */

export interface ActorContext {
  id: string;
  role: string;
  permissions: string[];
}

export function hasPermission(actor: ActorContext, permission: string): boolean {
  return actor.permissions.includes(permission);
}

export function canSeeInpatientMoney(actor: ActorContext): boolean {
  return (
    actor.permissions.includes(PERMISSIONS.INPATIENT_BILLING_VIEW) ||
    actor.permissions.includes(PERMISSIONS.INPATIENT_ANALYTICS_VIEW)
  );
}

type AnyDoc = Record<string, unknown> | null | undefined;

function strip(obj: AnyDoc, keys: string[]): void {
  if (!obj) return;
  for (const k of keys) delete obj[k];
}

/**
 * Inpatient admission DTOs expose insurance/financial-class context ONLY to
 * callers holding a financial permission. A float of financial line items is
 * attached by the billing view, never to a bare clinical chart.
 */
export function sanitizeAdmissionForActor<T extends Record<string, unknown>>(doc: T, actor: ActorContext): T {
  const out = { ...(doc as Record<string, unknown>) } as T;
  if (!canSeeInpatientMoney(actor)) {
    strip(out as AnyDoc, ['financialClass', 'insuranceAuthorization']);
    if ((out.insurance as Record<string, unknown> | undefined)?.coverage) {
      strip(out.insurance as Record<string, unknown>, ['coverage']);
    }
  }
  return out;
}

/** Removes `billing` / `insuranceCosts` aggregates for clinical-only callers. */
export function sanitizeBillingForActor<T extends Record<string, unknown>>(doc: T, actor: ActorContext): T {
  const out = { ...(doc as Record<string, unknown>) } as T;
  if (!canSeeInpatientMoney(actor)) {
    strip(out as AnyDoc, ['billing', 'insuranceCosts', 'totalCharges', 'patientResponsibility', 'insuranceCoveredAmount']);
  }
  return out;
}

/** Build an ActorContext from the protect-guarded AuthRequest. */
export function actorOf(req: { user?: { id: string; role: string; permissions?: string[] } }): ActorContext {
  return {
    id: req.user!.id,
    role: req.user!.role,
    permissions: req.user?.permissions ?? [],
  };
}
