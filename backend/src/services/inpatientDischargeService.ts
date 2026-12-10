import InpatientAdmission, { DischargeDisposition, InpatientAdmissionStatus } from '../models/InpatientAdmission';
import DischargePlan, { DischargeReadiness } from '../models/DischargePlan';
import DischargeSummary from '../models/DischargeSummary';
import Bed from '../models/Bed';
import { nextDischargeSummaryNumber } from './counterService';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { ActorContext, canSeeInpatientMoney, sanitizeBillingForActor } from './inpatientDto';
import { isValidId } from './inpatientWardService';
import type { AuthRequest } from '../types';
import { attachPatientNames } from '../utils/patientNames';

const DISPOSITIONS: DischargeDisposition[] = ['home', 'transfer_to_hospital', 'transfer_to_icu', 'against_medical_advice', 'deceased', 'other'];
const READINESS: DischargeReadiness[] = ['not_ready', 'planned', 'ready'];

async function requireActiveAdmission(id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const ad = await InpatientAdmission.findById(id);
  if (!ad) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  if (!['admitted', 'on_leave', 'ready_for_discharge'].includes(ad.status)) {
    throw new AppError(409, 'التنويم ليس نشطاً', 'ADMISSION_NOT_ACTIVE');
  }
  return ad;
}

/* ============================================================
 * DISCHARGE PLAN
 * ============================================================ */

export async function upsertDischargePlan(req: AuthRequest, actor: ActorContext, admissionId: string, payload: Record<string, unknown>) {
  const admission = await requireActiveAdmission(admissionId);
  const set: Record<string, unknown> = { admission: admissionId, patient: admission.patient, updatedBy: actor.id };
  if (payload.plannedDischargeDate !== undefined) {
    if (payload.plannedDischargeDate === '' || payload.plannedDischargeDate === null) set.plannedDischargeDate = null;
    else set.plannedDischargeDate = new Date(String(payload.plannedDischargeDate));
  }
  if (payload.dischargeReadiness && READINESS.includes(payload.dischargeReadiness as DischargeReadiness)) set.dischargeReadiness = payload.dischargeReadiness;
  if (payload.barriers !== undefined) set.barriers = payload.barriers;
  if (payload.followUpRequired !== undefined) set.followUpRequired = payload.followUpRequired;
  if (payload.followUpInstructions !== undefined) set.followUpInstructions = payload.followUpInstructions;
  if (payload.medications !== undefined) set.medications = payload.medications;
  if (payload.appointments !== undefined) set.appointments = payload.appointments;
  if (payload.responsibleDoctor !== undefined) set.responsibleDoctor = isValidId(payload.responsibleDoctor) ? payload.responsibleDoctor : null;

  const doc = await DischargePlan.findOneAndUpdate({ admission: admissionId }, { $set: set, $setOnInsert: { createdAt: new Date() } }, { new: true, upsert: true });
  if (doc.dischargeReadiness === 'ready') {
    await InpatientAdmission.updateOne({ _id: admissionId }, { $set: { status: 'ready_for_discharge', updatedBy: actor.id } });
  } else if (['not_ready', 'planned'].includes(doc.dischargeReadiness)) {
    // revert readiness marker if no longer ready
  }
  await logAudit(req, { action: 'inpatient.discharge_plan.updated', resource: 'DischargePlan', resourceId: String(doc._id), metadata: { admission: admissionId, readiness: doc.dischargeReadiness } });
  return doc;
}

export async function getDischargePlan(admissionId: string) {
  if (!isValidId(admissionId)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const doc = await DischargePlan.findOne({ admission: admissionId }).lean();
  if (doc) await attachPatientNames([doc as { patient?: unknown }]);
  return doc ?? null;
}

/* ============================================================
 * DISCHARGE SUMMARY
 * ============================================================ */

export interface CreateDischargeSummaryPayload {
  admission: string;
  admissionDiagnosis?: string;
  dischargeDiagnosis?: string;
  hospitalCourse?: string;
  procedures?: string[];
  investigations?: string[];
  medications?: string[];
  conditionAtDischarge?: string;
  followUp?: string;
  instructions?: string;
  dischargeDisposition: DischargeDisposition;
  doctor?: string;
}

export async function createDischargeSummary(req: AuthRequest, actor: ActorContext, payload: CreateDischargeSummaryPayload) {
  const admission = await requireActiveAdmission(String(payload.admission));
  if (!DISPOSITIONS.includes(payload.dischargeDisposition)) throw new AppError(400, 'جهة الخروج غير صحيحة', 'INVALID_DISPOSITION');
  const existing = await DischargeSummary.findOne({ admission: payload.admission }).lean();
  if (existing) throw new AppError(409, 'يوجد ملخص خروج مسجل لهذا التنويم', 'DISCHARGE_SUMMARY_EXISTS');
  const summaryNumber = await nextDischargeSummaryNumber();
  const doc = await DischargeSummary.create({
    summaryNumber,
    admission: admission._id,
    patient: admission.patient,
    admissionDiagnosis: payload.admissionDiagnosis ?? admission.primaryDiagnosis,
    dischargeDiagnosis: payload.dischargeDiagnosis,
    hospitalCourse: payload.hospitalCourse,
    procedures: payload.procedures,
    investigations: payload.investigations,
    medications: payload.medications,
    conditionAtDischarge: payload.conditionAtDischarge,
    followUp: payload.followUp,
    instructions: payload.instructions,
    dischargeDisposition: payload.dischargeDisposition,
    doctor: payload.doctor && isValidId(payload.doctor) ? payload.doctor : actor.id,
    status: 'draft',
    createdBy: actor.id,
  });
  await logAudit(req, { action: 'inpatient.discharge_summary.created', resource: 'DischargeSummary', resourceId: String(doc._id), metadata: { summaryNumber, admission: String(admission._id) } });
  return doc;
}

export async function updateDischargeSummary(req: AuthRequest, actor: ActorContext, id: string, payload: Record<string, unknown>) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const summary = await DischargeSummary.findById(id);
  if (!summary) throw new AppError(404, 'ملخص الخروج غير موجود', 'DISCHARGE_SUMMARY_NOT_FOUND');
  if (summary.status !== 'draft') throw new AppError(409, 'لا يمكن تعديل ملخص موقع', 'SUMMARY_SIGNED');
  const set: Record<string, unknown> = { updatedBy: actor.id };
  for (const k of ['admissionDiagnosis', 'dischargeDiagnosis', 'hospitalCourse', 'conditionAtDischarge', 'followUp', 'instructions'] as const) {
    if (payload[k] !== undefined) set[k] = payload[k];
  }
  for (const k of ['procedures', 'investigations', 'medications'] as const) {
    if (payload[k] !== undefined) set[k] = payload[k];
  }
  if (payload.dischargeDisposition && DISPOSITIONS.includes(payload.dischargeDisposition as DischargeDisposition)) set.dischargeDisposition = payload.dischargeDisposition;
  const updated = await DischargeSummary.findByIdAndUpdate(id, { $set: set }, { new: true });
  await logAudit(req, { action: 'inpatient.discharge_summary.updated', resource: 'DischargeSummary', resourceId: id, metadata: { summaryNumber: summary.summaryNumber } });
  return updated;
}

export async function signDischargeSummary(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await DischargeSummary.findOneAndUpdate(
    { _id: id, status: 'draft' },
    { $set: { status: 'signed', signedBy: actor.id, signedAt: new Date(), updatedBy: actor.id } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'لا يمكن توقيع ملخص غير مسودة أو موقع مسبقاً', 'SUMMARY_ALREADY_SIGNED');
  await logAudit(req, { action: 'inpatient.discharge_summary.signed', resource: 'DischargeSummary', resourceId: id, metadata: { summaryNumber: updated.summaryNumber } });
  return updated;
}

export async function amendDischargeSummary(req: AuthRequest, actor: ActorContext, id: string, noteText: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  if (!String(noteText || '').trim()) throw new AppError(400, 'نص التعديل مطلوب', 'AMENDMENT_REQUIRED');
  const summary = await DischargeSummary.findById(id);
  if (!summary) throw new AppError(404, 'ملخص الخروج غير موجود', 'DISCHARGE_SUMMARY_NOT_FOUND');
  if (summary.status !== 'signed') throw new AppError(409, 'لا يمكن تعديل ملخص غير موقع', 'SUMMARY_NOT_SIGNED');
  const updated = await DischargeSummary.findByIdAndUpdate(
    id,
    { $push: { amendments: { note: String(noteText).trim(), amendedBy: actor.id, amendedAt: new Date() } }, $set: { updatedBy: actor.id } },
    { new: true }
  );
  await logAudit(req, { action: 'inpatient.discharge_summary.amended', resource: 'DischargeSummary', resourceId: id, metadata: { summaryNumber: summary.summaryNumber } });
  return updated;
}

export async function getDischargeSummary(admissionId: string) {
  if (!isValidId(admissionId)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const doc = await DischargeSummary.findOne({ admission: admissionId }).populate('doctor', 'name').populate('patient', 'name mrn').lean();
  return doc ?? null;
}

/* ============================================================
 * DISCHARGE PROCESS — the terminal transition
 * ============================================================ */

export async function processDischarge(req: AuthRequest, actor: ActorContext, admissionId: string, payload: { disposition?: DischargeDisposition; notes?: string }) {
  const admission = await requireActiveAdmission(admissionId);
  const disposition = payload.disposition && DISPOSITIONS.includes(payload.disposition) ? payload.disposition : admission.dischargeDisposition;

  // Requirements: a signed discharge summary must exist (or be created ad-hoc
  // is not allowed — the summary is production-mandatory for a clean discharge).
  const summary = await DischargeSummary.findOne({ admission: admissionId });
  if (!summary) throw new AppError(409, 'يجب إنشاء وتوقيع ملخص الخروج أولاً', 'DISCHARGE_REQUIREMENTS_NOT_MET');
  if (summary.status !== 'signed') throw new AppError(409, 'يجب توقيع ملخص الخروج أولاً', 'DISCHARGE_REQUIREMENTS_NOT_MET');

  const plan = await DischargePlan.findOne({ admission: admissionId }).lean();
  if (plan && plan.dischargeReadiness === 'not_ready') {
    throw new AppError(409, 'خطة الخروج غير جاهزة بعد', 'DISCHARGE_REQUIREMENTS_NOT_MET');
  }

  const now = new Date();
  const admittedMs = admission.admittedAt ? admission.admittedAt.getTime() : now.getTime();
  const losDays = Math.max(0, Math.floor((now.getTime() - admittedMs) / (1000 * 60 * 60 * 24)));

  const update = {
    $set: {
      status: 'discharged' as InpatientAdmissionStatus,
      activeFlag: false,
      actualDischargeDate: now,
      dischargeDisposition: disposition,
      dischargeSummary: summary._id,
      lengthOfStayDays: losDays,
      updatedBy: actor.id,
    },
  };

  // Ordered, index-protected writes (the bed↔admission invariants are enforced by
  // the same partial unique indexes used for admission) — no multi-document
  // transaction is required.
  const updated = await InpatientAdmission.findByIdAndUpdate(admissionId, update, { new: true });
  await Bed.updateOne({ _id: admission.bed }, { $set: { status: 'available' as const }, $unset: { currentAdmission: 1 } });

  await logAudit(req, {
    action: 'inpatient.discharge.completed',
    resource: 'InpatientAdmission',
    resourceId: admissionId,
    metadata: { admissionNumber: admission.admissionNumber, disposition, lengthOfStayDays: losDays, summary: String(summary._id) },
  });
  return updated;
}

export { canSeeInpatientMoney, sanitizeBillingForActor };
