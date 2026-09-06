import Employee from '../models/Employee';
import { PERMISSIONS } from '../constants/permissions';
import { AppError } from './invoiceService';

/* ============================================================
 * HR actor context + DTO sanitizers.
 *
 * Visibility rules are enforced HERE on the server, never in the
 * frontend. Money fields are stripped unless the caller carries a
 * dedicated financial permission; negative tests prove the strip.
 * ============================================================ */

export interface ActorContext {
  id: string;
  role: string;
  permissions: string[];
}

export function canSeeMoney(actor: ActorContext): boolean {
  return (
    actor.permissions.includes(PERMISSIONS.HR_PAYROLL_VIEW) ||
    actor.permissions.includes(PERMISSIONS.SALARIES_VIEW)
  );
}

/** Resolves the Employee profile linked to the caller's login account. */
export async function employeeOfActor(actor: ActorContext) {
  return Employee.findOne({ user: actor.id }).lean();
}

/** Self-service guard: the caller must own an employee record. */
export async function requireSelfEmployee(actor: ActorContext) {
  const emp = await employeeOfActor(actor);
  if (!emp) throw new AppError(403, 'لا يوجد ملف موظف مرتبط بحسابك', 'EMPLOYEE_NOT_FOUND');
  return emp;
}

type AnyDoc = Record<string, unknown> | null | undefined;

function strip(obj: AnyDoc, keys: string[]): void {
  if (!obj) return;
  for (const k of keys) delete obj[k];
}

/**
 * Employees carry no money anymore (salary config lives in its own
 * collection), but the legacy embedded `salary` number may still exist on
 * pre-migration documents — always stripped for unauthorized actors.
 */
export function sanitizeEmployeeForActor<T extends Record<string, unknown>>(doc: T, actor: ActorContext): T {
  const out = { ...(doc as Record<string, unknown>) } as T;
  if (!canSeeMoney(actor)) strip(out as AnyDoc, ['salary']);
  return out;
}

/** Contract financial terms are invisible without a financial permission. */
export function sanitizeContractForActor<T extends Record<string, unknown>>(doc: T, actor: ActorContext): T {
  const out = { ...(doc as Record<string, unknown>) } as T;
  if (!canSeeMoney(actor)) {
    strip(out as AnyDoc, ['baseSalary', 'allowances', 'deductions']);
    const snap = out.salarySnapshot as Record<string, unknown> | undefined;
    if (snap) strip(snap, ['baseSalary', 'housingAllowance', 'transportAllowance', 'otherAllowances', 'fixedDeductions']);
  }
  return out;
}

/**
 * Payroll rows expose amounts ONLY to payroll-finance viewers.
 * The record owner may see their OWN payslip through the dedicated
 * payslip endpoint which passes isOwner=true.
 */
export function sanitizePayrollForActor<T extends Record<string, unknown>>(
  doc: T,
  actor: ActorContext,
  opts: { isOwner?: boolean; summaryOnly?: boolean } = {}
): T {
  const out = { ...(doc as Record<string, unknown>) } as T;
  const allowed = canSeeMoney(actor);
  if (!allowed && !opts.isOwner) {
    strip(out as AnyDoc, [
      'grossSalary',
      'totalDeductions',
      'netSalary',
      'allowances',
      'deductions',
      'financialTransaction',
    ]);
    const snap = out.salarySnapshot as Record<string, unknown> | undefined;
    if (snap) strip(snap, ['baseSalary', 'housingAllowance', 'transportAllowance', 'otherAllowances', 'fixedDeductions']);
  }
  if (opts.summaryOnly && !allowed) {
    // self payslip: keep net only — component-level detail AND the frozen
    // salary snapshot stay finance-only even for the record's owner
    strip(out as AnyDoc, ['allowances', 'deductions', 'financialTransaction']);
    const snapOwner = out.salarySnapshot as Record<string, unknown> | undefined;
    if (snapOwner) {
      strip(snapOwner, ['baseSalary', 'housingAllowance', 'transportAllowance', 'otherAllowances', 'fixedDeductions']);
    }
  }
  return out;
}

/** Attendance DTOs carry no financial data today — kept for uniform hardening
 *  so future fields cannot silently leak (defense in depth). */
export const ATTENDANCE_PUBLIC_KEYS = [
  '_id',
  'employee',
  'branch',
  'attendanceDate',
  'checkInAt',
  'checkOutAt',
  'attendanceStatus',
  'source',
  'shiftSnapshot',
  'scheduledDay',
  'lateMinutes',
  'workedMinutes',
  'notes',
  'approvedBy',
  'approvedAt',
  'createdAt',
  'updatedAt',
] as const;

export function sanitizeAttendanceForActor<T extends Record<string, unknown>>(doc: T): T {
  const out: Record<string, unknown> = {};
  for (const k of ATTENDANCE_PUBLIC_KEYS) {
    if (doc[k] !== undefined) out[k] = doc[k];
  }
  return out as T;
}

/** Stable permission probe used by routes and services alike. */
export function hasPermission(actor: ActorContext, permission: string): boolean {
  return actor.permissions.includes(permission);
}
