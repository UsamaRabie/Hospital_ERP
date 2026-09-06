import mongoose from 'mongoose';
import InpatientAdmission from '../models/InpatientAdmission';
import InpatientEncounter, { EncounterType, EncounterStatus } from '../models/InpatientEncounter';
import ProgressNote from '../models/ProgressNote';
import InpatientVitalSign from '../models/InpatientVitalSign';
import MedicationAdministration, { MedAdminStatus, MedAdminRoute } from '../models/MedicationAdministration';
import Medication from '../models/Medication';
import { nextInpatientEncounterNumber } from './counterService';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { ActorContext } from './inpatientDto';
import { isValidId } from './inpatientWardService';
import type { AuthRequest } from '../types';

const ENCOUNTER_TYPES: EncounterType[] = ['round', 'consultation', 'progress_note', 'procedure', 'other'];
const ENCOUNTER_STATUSES: EncounterStatus[] = ['draft', 'finalized'];
const MED_STATUSES: MedAdminStatus[] = ['scheduled', 'administered', 'missed', 'held', 'cancelled'];
const MED_ROUTES: MedAdminRoute[] = ['PO', 'IV', 'IM', 'SC', 'SL', 'TOPICAL', 'INHALED', 'RECTAL', 'OTHER'];

function isDupKey(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { code?: number }).code === 11000;
}

async function requireActiveAdmission(id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const ad = await InpatientAdmission.findById(id);
  if (!ad) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  if (!['admitted', 'on_leave', 'ready_for_discharge'].includes(ad.status)) {
    throw new AppError(409, 'لا يمكن إجراء عمليات سريرية على تنويم غير نشط', 'ADMISSION_NOT_ACTIVE');
  }
  return ad;
}

/* ============================================================
 * ENCOUNTERS
 * ============================================================ */

export interface CreateEncounterPayload {
  admission: string;
  doctor?: string;
  encounterType?: EncounterType;
  encounterDate?: string;
  chiefComplaint?: string;
  assessment?: string;
  diagnosis?: string;
  plan?: string;
  notes?: string;
}

export async function createEncounter(req: AuthRequest, actor: ActorContext, payload: CreateEncounterPayload) {
  const admission = await requireActiveAdmission(String(payload.admission));
  const encounterNumber = await nextInpatientEncounterNumber();
  const doc = await InpatientEncounter.create({
    encounterNumber,
    admission: admission._id,
    patient: admission.patient,
    doctor: payload.doctor ?? actor.id,
    encounterDate: payload.encounterDate && !Number.isNaN(new Date(payload.encounterDate).getTime()) ? new Date(payload.encounterDate) : new Date(),
    encounterType: payload.encounterType && ENCOUNTER_TYPES.includes(payload.encounterType) ? payload.encounterType : 'round',
    chiefComplaint: payload.chiefComplaint,
    assessment: payload.assessment,
    diagnosis: payload.diagnosis,
    plan: payload.plan,
    notes: payload.notes,
    status: 'draft',
    createdBy: actor.id,
  });
  await logAudit(req, { action: 'inpatient.encounter.created', resource: 'InpatientEncounter', resourceId: String(doc._id), metadata: { encounterNumber, admission: String(admission._id) } });
  return doc;
}

export async function updateEncounter(req: AuthRequest, actor: ActorContext, id: string, payload: Record<string, unknown>) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const enc = await InpatientEncounter.findById(id);
  if (!enc) throw new AppError(404, 'الجولة الطبية غير موجودة', 'ENCOUNTER_NOT_FOUND');
  if (enc.status !== 'draft') throw new AppError(409, 'لا يمكن تعديل جولة نهائية', 'ENCOUNTER_FINALIZED');
  const set: Record<string, unknown> = { updatedBy: actor.id };
  if (payload.chiefComplaint !== undefined) set.chiefComplaint = payload.chiefComplaint;
  if (payload.assessment !== undefined) set.assessment = payload.assessment;
  if (payload.diagnosis !== undefined) set.diagnosis = payload.diagnosis;
  if (payload.plan !== undefined) set.plan = payload.plan;
  if (payload.notes !== undefined) set.notes = payload.notes;
  const updated = await InpatientEncounter.findByIdAndUpdate(id, { $set: set }, { new: true });
  await logAudit(req, { action: 'inpatient.encounter.updated', resource: 'InpatientEncounter', resourceId: id, metadata: { encounterNumber: enc.encounterNumber } });
  return updated;
}

export async function finalizeEncounter(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await InpatientEncounter.findOneAndUpdate(
    { _id: id, status: 'draft' },
    { $set: { status: 'finalized', updatedBy: actor.id } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'لا يمكن اعتماد جولة غير مسودة أو معتمدة', 'ENCOUNTER_NOT_DRAFT');
  await logAudit(req, { action: 'inpatient.encounter.finalized', resource: 'InpatientEncounter', resourceId: id, metadata: { encounterNumber: updated.encounterNumber } });
  return updated;
}

export async function listEncounters(query: Record<string, unknown>, filters: { admission?: string; patient?: string; doctor?: string; status?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.admission && isValidId(filters.admission)) filter.admission = filters.admission;
  if (filters.patient && isValidId(filters.patient)) filter.patient = filters.patient;
  if (filters.doctor && isValidId(filters.doctor)) filter.doctor = filters.doctor;
  if (filters.status && ENCOUNTER_STATUSES.includes(filters.status as EncounterStatus)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    InpatientEncounter.find(filter).populate('doctor', 'name').sort({ encounterDate: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    InpatientEncounter.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

/* ============================================================
 * PROGRESS NOTES
 * ============================================================ */

export interface CreateProgressNotePayload {
  admission: string;
  doctor?: string;
  subjective?: string;
  objective?: string;
  assessment?: string;
  plan?: string;
  diagnoses?: string[];
  orders?: string[];
}

export async function createProgressNote(req: AuthRequest, actor: ActorContext, payload: CreateProgressNotePayload) {
  const admission = await requireActiveAdmission(String(payload.admission));
  const doc = await ProgressNote.create({
    admission: admission._id,
    patient: admission.patient,
    doctor: payload.doctor ?? actor.id,
    date: new Date(),
    subjective: payload.subjective,
    objective: payload.objective,
    assessment: payload.assessment,
    plan: payload.plan,
    diagnoses: payload.diagnoses,
    orders: payload.orders,
    status: 'draft',
    createdBy: actor.id,
  });
  await logAudit(req, { action: 'inpatient.progress_note.created', resource: 'ProgressNote', resourceId: String(doc._id), metadata: { admission: String(admission._id) } });
  return doc;
}

export async function updateProgressNote(req: AuthRequest, actor: ActorContext, id: string, payload: Record<string, unknown>) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const note = await ProgressNote.findById(id);
  if (!note) throw new AppError(404, 'الملاحظة غير موجودة', 'PROGRESS_NOTE_NOT_FOUND');
  if (note.status !== 'draft') throw new AppError(409, 'لا يمكن تعديل ملاحظة معتمدة', 'CLINICAL_NOTE_FINALIZED');
  const set: Record<string, unknown> = { updatedBy: actor.id };
  for (const k of ['subjective', 'objective', 'assessment', 'plan'] as const) {
    if (payload[k] !== undefined) set[k] = payload[k];
  }
  if (payload.diagnoses !== undefined) set.diagnoses = payload.diagnoses;
  if (payload.orders !== undefined) set.orders = payload.orders;
  const updated = await ProgressNote.findByIdAndUpdate(id, { $set: set }, { new: true });
  await logAudit(req, { action: 'inpatient.progress_note.updated', resource: 'ProgressNote', resourceId: id, metadata: {} });
  return updated;
}

export async function finalizeProgressNote(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await ProgressNote.findOneAndUpdate(
    { _id: id, status: 'draft' },
    { $set: { status: 'finalized', finalizedBy: actor.id, finalizedAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'لا يمكن اعتماد ملاحظة غير مسودة', 'CLINICAL_NOTE_FINALIZED');
  await logAudit(req, { action: 'inpatient.progress_note.finalized', resource: 'ProgressNote', resourceId: id, metadata: {} });
  return updated;
}

export async function amendProgressNote(req: AuthRequest, actor: ActorContext, id: string, noteText: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  if (!String(noteText || '').trim()) throw new AppError(400, 'نص التعديل مطلوب', 'AMENDMENT_REQUIRED');
  const existing = await ProgressNote.findById(id);
  if (!existing) throw new AppError(404, 'الملاحظة غير موجودة', 'PROGRESS_NOTE_NOT_FOUND');
  if (existing.status !== 'finalized') throw new AppError(409, 'لا يمكن تعديل ملاحظة غير معتمدة', 'CLINICAL_NOTE_NOT_FINALIZED');
  const updated = await ProgressNote.findByIdAndUpdate(
    id,
    { $push: { amendments: { note: String(noteText).trim(), amendedBy: actor.id, amendedAt: new Date() } }, $set: { updatedBy: actor.id } },
    { new: true }
  );
  await logAudit(req, { action: 'inpatient.progress_note.amended', resource: 'ProgressNote', resourceId: id, metadata: { amendments: updated?.amendments?.length } });
  return updated;
}

export async function listProgressNotes(query: Record<string, unknown>, filters: { admission?: string; patient?: string; status?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.admission && isValidId(filters.admission)) filter.admission = filters.admission;
  if (filters.patient && isValidId(filters.patient)) filter.patient = filters.patient;
  if (filters.status && ['draft', 'finalized'].includes(filters.status)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    ProgressNote.find(filter).populate('doctor', 'name').sort({ date: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    ProgressNote.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

/* ============================================================
 * VITALS
 * ============================================================ */

export interface RecordVitalPayload {
  admission: string;
  recordedAt?: string;
  temperature?: number;
  heartRate?: number;
  respiratoryRate?: number;
  bloodPressureSystolic?: number;
  bloodPressureDiastolic?: number;
  oxygenSaturation?: number;
  weight?: number;
  painScore?: number;
  notes?: string;
}

const VITAL_RANGES: Record<string, [number, number]> = {
  temperature: [20, 46],
  heartRate: [5, 300],
  respiratoryRate: [2, 120],
  bloodPressureSystolic: [30, 300],
  bloodPressureDiastolic: [10, 200],
  oxygenSaturation: [0, 100],
  weight: [0, 500],
  painScore: [0, 10],
};

export async function recordVital(req: AuthRequest, actor: ActorContext, payload: RecordVitalPayload) {
  const admission = await requireActiveAdmission(String(payload.admission));
  const numeric: Array<keyof RecordVitalPayload> = [
    'temperature', 'heartRate', 'respiratoryRate', 'bloodPressureSystolic', 'bloodPressureDiastolic', 'oxygenSaturation', 'weight', 'painScore',
  ];
  const hasValue = numeric.some((k) => payload[k] !== undefined && payload[k] !== null);
  if (!hasValue) throw new AppError(400, 'يجب تسجيل قيمة سريرية واحدة على الأقل', 'NO_VITAL_VALUE');
  for (const k of numeric) {
    if (payload[k] === undefined || payload[k] === null) continue;
    const v = Number(payload[k]);
    if (!Number.isFinite(v)) throw new AppError(400, 'قيمة غير صحيحة', 'INVALID_VITAL_SIGN');
    const range = VITAL_RANGES[k as string];
    if (range && (v < range[0] || v > range[1])) throw new AppError(400, `قيمة ${k} خارج النطاق الفسيولوجي`, 'INVALID_VITAL_SIGN');
  }
  const doc = await InpatientVitalSign.create({
    admission: admission._id,
    patient: admission.patient,
    recordedAt: payload.recordedAt && !Number.isNaN(new Date(payload.recordedAt).getTime()) ? new Date(payload.recordedAt) : new Date(),
    temperature: payload.temperature,
    heartRate: payload.heartRate,
    respiratoryRate: payload.respiratoryRate,
    bloodPressureSystolic: payload.bloodPressureSystolic,
    bloodPressureDiastolic: payload.bloodPressureDiastolic,
    oxygenSaturation: payload.oxygenSaturation,
    weight: payload.weight,
    painScore: payload.painScore,
    recordedBy: actor.id,
    notes: payload.notes,
  });
  await logAudit(req, { action: 'inpatient.vitals.recorded', resource: 'InpatientVitalSign', resourceId: String(doc._id), metadata: { admission: String(admission._id) } });
  return doc;
}

export async function listVitals(query: Record<string, unknown>, filters: { admission?: string; patient?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.admission && isValidId(filters.admission)) filter.admission = filters.admission;
  if (filters.patient && isValidId(filters.patient)) filter.patient = filters.patient;
  const [docs, total] = await Promise.all([
    InpatientVitalSign.find(filter).sort({ recordedAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    InpatientVitalSign.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

export async function latestVitals(filters: { admission?: string; patient?: string }) {
  const filter: Record<string, unknown> = {};
  if (filters.admission && isValidId(filters.admission)) filter.admission = filters.admission;
  if (filters.patient && isValidId(filters.patient)) filter.patient = filters.patient;
  const doc = await InpatientVitalSign.findOne(filter).sort({ recordedAt: -1, createdAt: -1 }).lean();
  return doc ?? null;
}

/* ============================================================
 * MEDICATION ADMINISTRATION
 * ============================================================ */

export interface ScheduleMedicationPayload {
  admission: string;
  medication: string;
  dose: string;
  unit?: string;
  route?: MedAdminRoute;
  scheduledAt?: string;
}

export async function scheduleMedication(req: AuthRequest, actor: ActorContext, payload: ScheduleMedicationPayload) {
  const admission = await requireActiveAdmission(String(payload.admission));
  if (!isValidId(payload.medication)) throw new AppError(400, 'معرف الدواء غير صالح', 'INVALID_ID');
  const med = await Medication.findById(payload.medication).lean();
  if (!med) throw new AppError(400, 'الدواء غير موجود', 'MEDICATION_NOT_FOUND');
  if (!String(payload.dose || '').trim()) throw new AppError(400, 'الجرعة مطلوبة', 'DOSE_REQUIRED');
  const scheduledAt = payload.scheduledAt && !Number.isNaN(new Date(payload.scheduledAt).getTime()) ? new Date(payload.scheduledAt) : undefined;

  try {
    const doc = await MedicationAdministration.create({
      admission: admission._id,
      patient: admission.patient,
      medication: payload.medication,
      dose: String(payload.dose).trim(),
      unit: payload.unit,
      route: payload.route && MED_ROUTES.includes(payload.route) ? payload.route : 'PO',
      scheduledAt,
      status: 'scheduled',
    });
    await logAudit(req, { action: 'inpatient.medication.scheduled', resource: 'MedicationAdministration', resourceId: String(doc._id), metadata: { admission: String(admission._id), medication: String(payload.medication) } });
    return doc;
  } catch (err) {
    if (isDupKey(err)) throw new AppError(409, 'الجرعة المجدولة مسجلة مسبقاً', 'MEDICATION_ALREADY_ADMINISTERED');
    throw err;
  }
}

export async function administerMedication(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await MedicationAdministration.findOneAndUpdate(
    { _id: id, status: 'scheduled' },
    { $set: { status: 'administered', administeredBy: actor.id, administeredAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'لا يمكن إعطاء جرعة غير مجدولة', 'MEDICATION_ALREADY_ADMINISTERED');
  await logAudit(req, { action: 'inpatient.medication.administered', resource: 'MedicationAdministration', resourceId: id, metadata: { medication: String(updated.medication) } });
  return updated;
}

export async function updateMedAdminStatus(req: AuthRequest, actor: ActorContext, id: string, status: 'missed' | 'held' | 'cancelled', reason: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  if (!['scheduled', 'administered'].includes((await MedicationAdministration.findById(id))?.status ?? '')) {
    throw new AppError(409, 'لا يمكن تغيير حالة هذه الجرعة', 'MEDICATION_ALREADY_ADMINISTERED');
  }
  const updated = await MedicationAdministration.findOneAndUpdate(
    { _id: id, status: 'scheduled' },
    { $set: { status, reason: String(reason || '').trim() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'لا يمكن تغيير حالة الجرعة في حالتها الحالية', 'MEDICATION_ALREADY_ADMINISTERED');
  await logAudit(req, { action: `inpatient.medication.${status}`, resource: 'MedicationAdministration', resourceId: id, metadata: { reason: String(reason || '').trim() } });
  return updated;
}

export async function listMedAdministrations(query: Record<string, unknown>, filters: { admission?: string; patient?: string; status?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.admission && isValidId(filters.admission)) filter.admission = filters.admission;
  if (filters.patient && isValidId(filters.patient)) filter.patient = filters.patient;
  if (filters.status && MED_STATUSES.includes(filters.status as MedAdminStatus)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    MedicationAdministration.find(filter).populate('medication', 'name').populate('administeredBy', 'name').sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    MedicationAdministration.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}
