import mongoose from 'mongoose';
import PayrollSettings from '../models/PayrollSettings';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { ActorContext } from './hrDto';
import type { AuthRequest } from '../types';
import type { PayrollRules } from '../utils/payrollMath';

const DEFAULTS = {
  expectedWorkingDays: 30,
  absenceDeductionEnabled: true,
  unpaidLeaveDeductionEnabled: true,
  lateDeductionPerOccurrence: null as number | null,
  overtimeRate: 1.25,
  overtimeEnabled: true,
  advanceRecoveryEnabled: true,
  currency: 'SAR',
};

/** Load (or lazily create) the single active settings document. */
export async function getSettingsDoc() {
  let doc = await PayrollSettings.findOne().lean();
  if (!doc) {
    const created = await PayrollSettings.create(DEFAULTS);
    doc = await PayrollSettings.findById(created._id).lean();
  }
  if (!doc) throw new AppError(500, 'تعذر تحميل إعدادات الرواتب', 'SETTINGS_NOT_AVAILABLE');
  return doc;
}

export async function getPayrollSettings() {
  return getSettingsDoc();
}

export interface UpdateSettingsPayload {
  expectedWorkingDays?: number;
  absenceDeductionEnabled?: boolean;
  unpaidLeaveDeductionEnabled?: boolean;
  lateDeductionPerOccurrence?: number | null;
  overtimeRate?: number;
  overtimeEnabled?: boolean;
  advanceRecoveryEnabled?: boolean;
  currency?: string;
}

/** Validate + persist settings. Number fields are coerced to finite values. */
export async function updatePayrollSettings(req: AuthRequest, actor: ActorContext, payload: UpdateSettingsPayload) {
  const set: Record<string, unknown> = {};
  if (payload.expectedWorkingDays !== undefined) {
    const v = Math.round(Number(payload.expectedWorkingDays));
    if (!Number.isFinite(v) || v < 1 || v > 31) throw new AppError(400, 'أيام العمل الافتراضية يجب أن تكون بين 1 و 31', 'SETTINGS_INVALID');
    set.expectedWorkingDays = v;
  }
  if (payload.absenceDeductionEnabled !== undefined) set.absenceDeductionEnabled = Boolean(payload.absenceDeductionEnabled);
  if (payload.unpaidLeaveDeductionEnabled !== undefined) set.unpaidLeaveDeductionEnabled = Boolean(payload.unpaidLeaveDeductionEnabled);
  if (payload.lateDeductionPerOccurrence !== undefined) {
    if (payload.lateDeductionPerOccurrence === null) set.lateDeductionPerOccurrence = null;
    else {
      const v = Number(payload.lateDeductionPerOccurrence);
      if (!Number.isFinite(v) || v < 0) throw new AppError(400, 'خصم التأخير غير صحيح', 'SETTINGS_INVALID');
      set.lateDeductionPerOccurrence = Math.round(v * 100) / 100;
    }
  }
  if (payload.overtimeRate !== undefined) {
    const v = Number(payload.overtimeRate);
    if (!Number.isFinite(v) || v < 0.5 || v > 5) throw new AppError(400, 'معدل العمل الإضافي غير صحيح', 'SETTINGS_INVALID');
    set.overtimeRate = v;
  }
  if (payload.overtimeEnabled !== undefined) set.overtimeEnabled = Boolean(payload.overtimeEnabled);
  if (payload.advanceRecoveryEnabled !== undefined) set.advanceRecoveryEnabled = Boolean(payload.advanceRecoveryEnabled);
  if (payload.currency !== undefined) set.currency = String(payload.currency).trim().slice(0, 8);

  let doc = await PayrollSettings.findOne();
  if (!doc) {
    doc = await PayrollSettings.create({ ...DEFAULTS, ...set, updatedBy: actor.id });
  } else {
    doc = await PayrollSettings.findByIdAndUpdate(doc._id, { $set: { ...set, updatedBy: actor.id } }, { new: true });
  }
  await logAudit(req, {
    action: 'hr.payroll_settings_updated',
    resource: 'PayrollSettings',
    resourceId: String(doc!._id),
    metadata: { changedKeys: Object.keys(set) },
  });
  return doc;
}

/** The settings mapped into the pure computePayroll `PayrollRules` shape. */
export async function buildPayrollRules(overrides: Partial<PayrollRules> = {}): Promise<PayrollRules> {
  const s = await getSettingsDoc();
  return {
    expectedWorkingDays: s.expectedWorkingDays ?? DEFAULTS.expectedWorkingDays,
    absenceDeductionEnabled: s.absenceDeductionEnabled ?? DEFAULTS.absenceDeductionEnabled,
    unpaidLeaveDeductionEnabled: s.unpaidLeaveDeductionEnabled ?? DEFAULTS.unpaidLeaveDeductionEnabled,
    lateDeductionPerOccurrence: s.lateDeductionPerOccurrence ?? null,
    ...overrides,
  };
}

/** The settings mapped into the overtime computation shape. */
export async function buildOvertimeRules() {
  const s = await getSettingsDoc();
  return {
    overtimeEnabled: s.overtimeEnabled ?? DEFAULTS.overtimeEnabled,
    overtimeRate: s.overtimeRate ?? DEFAULTS.overtimeRate,
    advanceRecoveryEnabled: s.advanceRecoveryEnabled ?? DEFAULTS.advanceRecoveryEnabled,
    currency: s.currency ?? DEFAULTS.currency,
  };
}

export { DEFAULTS as PAYROLL_SETTINGS_DEFAULTS };
