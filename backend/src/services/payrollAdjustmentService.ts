import mongoose from 'mongoose';
import PayrollAdjustment, { AdjustmentType } from '../models/PayrollAdjustment';
import PayrollRecord from '../models/PayrollRecord';
import PayrollPeriod from '../models/PayrollPeriod';
import { logAudit } from './auditService';
import { refreshPeriodTotals } from './hrPayrollService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { ActorContext } from './hrDto';
import type { AuthRequest } from '../types';

const ROUND2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const TYPES: AdjustmentType[] = ['bonus', 'deduction', 'correction'];

/* An adjustment may only be applied to a record whose period is still in the
   calculated/approved territory — once paid/closed the numbers are locked. */
const EDITABLE_PERIOD_STATUSES = ['calculated', 'approved'];

export async function listAdjustments(actor: ActorContext, filters: { periodId?: string; recordId?: string; status?: string }, query: Record<string, unknown>) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.periodId && mongoose.isValidObjectId(filters.periodId)) filter.payrollPeriod = filters.periodId;
  if (filters.recordId && mongoose.isValidObjectId(filters.recordId)) filter.payrollRecord = filters.recordId;
  if (filters.status && ['applied', 'reverted'].includes(filters.status)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    PayrollAdjustment.find(filter).populate('employee', 'name employeeCode').sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    PayrollAdjustment.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

export interface CreateAdjustmentPayload {
  payrollRecord: string;
  type: AdjustmentType;
  amount: number;
  label: string;
  reason: string;
}

export async function createAdjustment(req: AuthRequest, actor: ActorContext, payload: CreateAdjustmentPayload) {
  if (!mongoose.isValidObjectId(String(payload.payrollRecord))) throw new AppError(400, 'معرف سجل الرواتب غير صحيح', 'INVALID_ID');
  const record = await PayrollRecord.findById(payload.payrollRecord);
  if (!record) throw new AppError(404, 'سجل الرواتب غير موجود', 'PAYROLL_RECORD_NOT_FOUND');
  if (!TYPES.includes(payload.type)) throw new AppError(400, 'نوع التسوية غير صحيح', 'ADJUSTMENT_INVALID_TYPE');

  const period = await PayrollPeriod.findById(record.payrollPeriod).lean();
  if (!period) throw new AppError(404, 'دورة الرواتب غير موجودة', 'PERIOD_NOT_FOUND');
  if (!EDITABLE_PERIOD_STATUSES.includes(period.status)) {
    throw new AppError(409, 'لا يمكن تعديل سجل مدفوع أو مغلق', 'ADJUSTMENT_LOCKED');
  }

  const amountRaw = Number(payload.amount);
  if (!Number.isFinite(amountRaw) || amountRaw === 0) throw new AppError(400, 'مبلغ التسوية يجب أن يكون غير صفري', 'ADJUSTMENT_INVALID_AMOUNT');
  const signed = payload.type === 'bonus' || payload.type === 'correction'
    ? Math.abs(amountRaw)
    : -Math.abs(amountRaw);
  const amount = ROUND2(signed);
  const label = String(payload.label || '').trim();
  if (!label) throw new AppError(400, 'الوصف مطلوب', 'ADJUSTMENT_LABEL_REQUIRED');
  if (!String(payload.reason || '').trim()) throw new AppError(400, 'السبب مطلوب', 'ADJUSTMENT_REASON_REQUIRED');

  const adjustment = await PayrollAdjustment.create({
    employee: record.employee,
    payrollRecord: record._id,
    payrollPeriod: record.payrollPeriod,
    type: payload.type,
    amount,
    label,
    reason: String(payload.reason).trim(),
    status: 'applied',
    createdBy: actor.id,
  });

  /* Recompute the record's net to reflect the adjustment. */
  const newAdjTotal = ROUND2((record.adjustmentTotal || 0) + amount);
  const newNet = ROUND2(record.netSalary + amount);
  await PayrollRecord.updateOne(
    { _id: record._id },
    { $set: { adjustmentTotal: newAdjTotal, netSalary: Math.max(newNet, 0) } }
  );
  /* the period total is the sum of its slips, so it has to move with them */
  await refreshPeriodTotals(String(record.payrollPeriod));

  await logAudit(req, {
    action: 'hr.payroll_adjustment_created',
    resource: 'PayrollAdjustment',
    resourceId: String(adjustment._id),
    metadata: { label, amount, netAfter: newNet },
  });

  return adjustment;
}

/** Revert an applied adjustment (restores the record's net before it was applied). */
export async function revertAdjustment(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'معرف غير صحيح', 'INVALID_ID');
  const adjustment = await PayrollAdjustment.findById(id);
  if (!adjustment) throw new AppError(404, 'التسوية غير موجودة', 'ADJUSTMENT_NOT_FOUND');
  if (adjustment.status !== 'applied') throw new AppError(409, 'هذه التسوية ملغاة بالفعل', 'ADJUSTMENT_ALREADY_REVERTED');

  const record = await PayrollRecord.findById(adjustment.payrollRecord);
  if (!record) throw new AppError(404, 'سجل الرواتب غير موجود', 'PAYROLL_RECORD_NOT_FOUND');
  const period = await PayrollPeriod.findById(adjustment.payrollPeriod).lean();
  if (!period || !EDITABLE_PERIOD_STATUSES.includes(period.status)) {
    throw new AppError(409, 'لا يمكن التراجع عن تسوية في دورة مدفوعة أو مغلقة', 'ADJUSTMENT_LOCKED');
  }

  const newAdjTotal = ROUND2((record.adjustmentTotal || 0) - adjustment.amount);
  const newNet = ROUND2(record.netSalary - adjustment.amount);
  await PayrollAdjustment.updateOne(
    { _id: adjustment._id },
    { $set: { status: 'reverted', revertedBy: actor.id, revertedAt: new Date() } }
  );
  adjustment.status = 'reverted';
  adjustment.revertedBy = actor.id as never;
  adjustment.revertedAt = new Date() as never;
  await PayrollRecord.updateOne(
    { _id: record._id },
    { $set: { adjustmentTotal: newAdjTotal, netSalary: Math.max(newNet, 0) } }
  );
  await refreshPeriodTotals(String(record.payrollPeriod));

  await logAudit(req, {
    action: 'hr.payroll_adjustment_reverted',
    resource: 'PayrollAdjustment',
    resourceId: String(adjustment._id),
    metadata: { reason: String(reason || '').trim(), netAfter: newNet },
  });
  return adjustment;
}
