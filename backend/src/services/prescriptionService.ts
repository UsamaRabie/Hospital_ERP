import Prescription, {
  IPrescriptionDocument,
  IPrescriptionItem,
  PrescriptionStatus,
} from '../models/Prescription';
import Medication from '../models/Medication';
import Visit from '../models/Visit';
import Appointment from '../models/Appointment';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { AppError } from './invoiceService';
import { assertTransition, DISPENSABLE_STATUSES } from './prescriptionStateMachine';
import { nextPrescriptionNumber } from './counterService';
import { logger, fireAndForget } from '../utils/logger';
import { sendTelegramMessage } from '../utils/telegramBot';
import { formatArabicDate } from '../utils/helpers';
import { assertDoctorPatientAccess } from './careAccess';

/* Prescription use-cases. Ownership is ALWAYS derived from the session
   (userId) — never trusted from client payloads. Status transitions go
   exclusively through this module (see PHARMACY-ARCHITECTURE.md). */

export interface RawItemInput {
  medicationId?: string;
  medication?: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  quantity?: number;
}

export interface CreateDraftInput {
  userId: string;
  appointmentId?: string;
  visitId?: string;
  patientId?: string;
  items: unknown;
  notes?: string;
}

function str(v: unknown, max: number): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  return String(v).trim().slice(0, max) || undefined;
}

interface CatalogEntry {
  _id: any;
  code: string;
  genericName: string;
  brandName?: string;
  strength?: string;
  dosageForm: string;
  route: string;
}

/**
 * Normalizes client items; when medicationId is present it is authoritative:
 * the medication must exist and be active, snapshot + display text are built
 * server-side. Free-text-only items remain legal for legacy/unlisted OTC.
 */
export async function resolveItems(raw: unknown): Promise<IPrescriptionItem[]> {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new AppError(400, 'يجب إضافة دواء واحد على الأقل', 'ITEMS_REQUIRED');
  }
  if (raw.length > 20) {
    throw new AppError(400, 'الوصفة يجب ألا تتجاوز 20 دواءً', 'TOO_MANY_ITEMS');
  }

  const ids = [...new Set(raw.map((r: any) => String(r?.medicationId || '')).filter(Boolean))];
  const catalog = new Map<string, CatalogEntry>();
  if (ids.length > 0) {
    const meds = await Medication.find({ _id: { $in: ids } }).lean();
    for (const m of meds) catalog.set(String((m as any)._id), m as unknown as CatalogEntry);
  }

  return raw.map((r: any, idx: number): IPrescriptionItem => {
    let display: string | undefined;
    let snapshot: IPrescriptionItem['snapshot'];
    let linkedId: any;

    const rawLinkId = r?.medicationId ? String(r.medicationId) : '';
    if (rawLinkId) {
      const med = catalog.get(rawLinkId);
      if (!med) {
        throw new AppError(400, `الدواء رقم ${idx + 1} غير موجود في الدليل`, 'MEDICATION_NOT_FOUND');
      }
      if ((med as any).active === false) {
        throw new AppError(400, `الدواء "${med.genericName}" مؤرشف ولا يمكن وصفه`, 'MEDICATION_INACTIVE');
      }
      linkedId = med._id;
      snapshot = {
        code: med.code,
        genericName: med.genericName,
        brandName: med.brandName || undefined,
        strength: med.strength || undefined,
        dosageForm: med.dosageForm,
        route: med.route,
      };
      display = med.brandName ? `${med.brandName} (${med.genericName})` : med.genericName;
    } else {
      display = str(r?.medication, 300);
      if (!display) {
        throw new AppError(400, `اسم الدواء رقم ${idx + 1} مطلوب`, 'MEDICATION_NAME_REQUIRED');
      }
    }

    let quantity = Number(r?.quantity ?? 1);
    if (!Number.isFinite(quantity)) quantity = 1;
    quantity = Math.floor(quantity);
    if (quantity < 1 || quantity > 1000) {
      throw new AppError(400, `كمية الدواء رقم ${idx + 1} يجب أن تكون بين 1 و 1000`, 'INVALID_QUANTITY');
    }

    return {
      ...(linkedId ? { medicationId: linkedId } : {}),
      medication: display as string,
      ...(snapshot ? { snapshot } : {}),
      dosage: str(r?.dosage, 200),
      frequency: str(r?.frequency, 200),
      duration: str(r?.duration, 200),
      instructions: str(r?.instructions, 500),
      quantity,
      remainingQuantity: 0, // armed at issue time
    };
  });
}

/** Issue-time clinical completeness gate: every item needs dosage + frequency. */
function assertIssueReady(items: Array<Partial<IPrescriptionItem>>): void {
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (!it.dosage || !it.frequency) {
      throw new AppError(422, `الدواء رقم ${i + 1} يحتاج جرعة وتكرار قبل الإصدار`, 'INCOMPLETE_ITEM_FOR_ISSUE');
    }
  }
}

async function assertPrescriber(userId: string): Promise<{ doctorId: any }> {
  const doctor = await Doctor.findOne({ user: userId }).select('_id');
  if (!doctor) throw new AppError(403, 'غير مصرح — هذه العملية متاحة للطبيب المعالج فقط', 'NOT_PRESCRIBER');
  return { doctorId: doctor._id };
}

/* ============================ CREATE DRAFT ============================ */

export async function createDraftPrescription(input: CreateDraftInput): Promise<IPrescriptionDocument> {
  const { doctorId } = await assertPrescriber(input.userId);
  const items = await resolveItems(input.items);

  let finalPatientId = input.patientId;
  let appointmentId: string | undefined;
  let visitId: string | undefined;

  if (input.appointmentId) {
    const appt = await Appointment.findById(input.appointmentId);
    if (!appt) throw new AppError(404, 'الموعد غير موجود', 'APPOINTMENT_NOT_FOUND');
    if (String(appt.doctor) !== String(doctorId)) {
      throw new AppError(403, 'هذا الموعد ليس لك', 'APPOINTMENT_NOT_OWNED');
    }
    finalPatientId = String(appt.patient);
    appointmentId = String(appt._id);
  } else if (input.visitId) {
    const visit = await Visit.findById(input.visitId);
    if (!visit || String(visit.doctor) !== String(doctorId)) {
      throw new AppError(403, 'هذه الزيارة ليست لك', 'VISIT_NOT_OWNED');
    }
    finalPatientId = String(visit.patient);
    visitId = String(visit._id);
    appointmentId = visit.appointment ? String(visit.appointment) : undefined;
  } else if (finalPatientId) {
    /* No encounter context — require an existing care relationship */
    await assertDoctorPatientAccess(String(doctorId), String(finalPatientId));
  } else {
    throw new AppError(400, 'المريض مطلوب', 'PATIENT_REQUIRED');
  }

  const patientExists = await Patient.exists({ _id: finalPatientId });
  if (!patientExists) throw new AppError(404, 'المريض غير موجود', 'PATIENT_NOT_FOUND');

  return Prescription.create({
    patient: finalPatientId,
    doctor: doctorId,
    ...(appointmentId ? { appointment: appointmentId } : {}),
    ...(visitId ? { visit: visitId } : {}),
    items,
    notes: str(input.notes, 2000),
    status: 'draft',
    createdBy: input.userId,
  });
}

/* ============================ UPDATE DRAFT ============================ */

export async function updateDraftPrescription(
  prescriptionId: string,
  userId: string,
  patch: { items?: unknown; notes?: string }
): Promise<IPrescriptionDocument> {
  const { doctorId } = await assertPrescriber(userId);

  const rx = await Prescription.findById(prescriptionId);
  if (!rx) throw new AppError(404, 'الوصفة غير موجودة', 'PRESCRIPTION_NOT_FOUND');
  if (String(rx.doctor) !== String(doctorId)) {
    throw new AppError(403, 'غير مصرح — التعديل متاح للطبيب المعالج فقط', 'EDIT_NOT_PRESCRIBER');
  }
  if (rx.status !== 'draft') {
    throw new AppError(409, 'لا يمكن تعديل الوصفة بعد إصدارها', 'PRESCRIPTION_NOT_EDITABLE');
  }

  if (patch.items !== undefined) {
    rx.items = (await resolveItems(patch.items)) as any;
  }
  if (patch.notes !== undefined) rx.notes = str(patch.notes, 2000);

  await rx.save();
  return rx;
}

/* ============================== ISSUE ================================= */

export function buildPrescriptionText(
  doctorName: string,
  date: Date,
  items: Array<{
    medication: string;
    dosage?: string;
    frequency?: string;
    duration?: string;
    instructions?: string;
    quantity?: number;
  }>,
  notes?: string,
  prescriptionNumber?: string
): string {
  const lines = [
    `💊 <b>وصفة طبية${prescriptionNumber ? ` ${prescriptionNumber}` : ''}</b>`,
    ``,
    `👨‍⚕️ <b>الطبيب:</b> د. ${doctorName}`,
    `📅 <b>التاريخ:</b> ${formatArabicDate(date)}`,
    ``,
    `📋 <b>الأدوية:</b>`,
  ];
  for (const item of items) {
    lines.push(`• <b>${item.medication}</b>${item.quantity && item.quantity > 1 ? ` × ${item.quantity}` : ''}`);
    if (item.dosage) lines.push(`   الجرعة: ${item.dosage}`);
    if (item.frequency) lines.push(`   التكرار: ${item.frequency}`);
    if (item.duration) lines.push(`   المدة: ${item.duration}`);
    if (item.instructions) lines.push(`   تعليمات: ${item.instructions}`);
  }
  if (notes) lines.push(``, `📝 <b>ملاحظات:</b> ${notes}`);
  return lines.join('\n');
}

/** In-app notification sync-fast; Telegram fire-and-forget (never blocks/rolls back). */
async function notifyPatientIssued(rx: IPrescriptionDocument): Promise<void> {
  try {
    const patientDoc = await Patient.findById(rx.patient).populate('user', '_id telegramChatId');
    const patientUser: any = patientDoc?.user;
    if (!patientUser) return;

    const doctorDoc = await Doctor.findById(rx.doctor).populate('user', 'name');
    const doctorUser: any = doctorDoc?.user;

    try {
      const NotificationModel = (await import('../models/Notification')).default;
      const notif = await NotificationModel.create({
        user: patientUser._id,
        title: 'وصفة طبية جديدة',
        message: `قام د. ${doctorUser?.name || ''} بإصدار وصفة طبية جديدة لك`,
        type: 'appointment',
        relatedId: String(rx._id),
      });
      const { emitNotification } = await import('../utils/socket');
      emitNotification(String(patientUser._id), notif);
    } catch (e) {
      logger.error('[PRESCRIPTION NOTIFY] in-app failed', { error: String(e) });
    }

    if (patientUser.telegramChatId) {
      const text = buildPrescriptionText(
        doctorUser?.name || '',
        rx.issuedAt || new Date(),
        rx.items as any,
        rx.notes,
        rx.prescriptionNumber
      );
      const chatId = Number(patientUser.telegramChatId);
      const prescriptionId = String(rx._id);
      fireAndForget(
        (async () => {
          const sent = await sendTelegramMessage(chatId, text);
          if (sent) {
            await Prescription.updateOne({ _id: prescriptionId }, { $addToSet: { notifiedVia: 'telegram' } });
          }
        })(),
        'prescription-telegram'
      );
    }
  } catch (e) {
    logger.error('[PRESCRIPTION NOTIFY] failed', { error: String(e) });
  }
}

/** Links the latest active prescription onto the encounter pointers. */
async function linkEncounterPointers(rx: IPrescriptionDocument): Promise<void> {
  try {
    if (rx.visit) {
      await Visit.updateOne(
        { _id: rx.visit, $or: [{ prescription: { $exists: false } }, { prescription: null }] },
        { $set: { prescription: rx._id } }
      );
    }
    if (rx.appointment) {
      await Appointment.updateOne(
        { _id: rx.appointment, $or: [{ prescription: { $exists: false } }, { prescription: null }] },
        { $set: { prescription: rx._id } }
      );
    }
  } catch (e) {
    logger.error('[RX POINTER] link failed', { error: String(e) });
  }
}

export async function issuePrescription(prescriptionId: string, userId: string): Promise<IPrescriptionDocument> {
  const { doctorId } = await assertPrescriber(userId);

  const rx = await Prescription.findById(prescriptionId);
  if (!rx) throw new AppError(404, 'الوصفة غير موجودة', 'PRESCRIPTION_NOT_FOUND');
  if (String(rx.doctor) !== String(doctorId)) {
    throw new AppError(403, 'غير مصرح — الإصدار متاح للطبيب المعالج فقط', 'ISSUE_NOT_PRESCRIBER');
  }
  assertTransition(rx.status, 'issued');
  assertIssueReady(rx.items as unknown as Array<Partial<IPrescriptionItem>>);

  rx.prescriptionNumber = await nextPrescriptionNumber();
  rx.status = 'issued';
  rx.issuedAt = new Date();
  rx.issuedBy = userId as any;
  for (const it of rx.items) it.remainingQuantity = it.quantity;

  await rx.save();
  await linkEncounterPointers(rx);
  void notifyPatientIssued(rx); // fire-and-forget by design

  return rx;
}

/** Legacy one-shot path: create + immediate issue (used by existing UI/scripts). */
export async function createAndIssuePrescription(input: CreateDraftInput): Promise<IPrescriptionDocument> {
  const draft = await createDraftPrescription(input);
  assertIssueReady(draft.items as unknown as Array<Partial<IPrescriptionItem>>);
  return issuePrescription(String(draft._id), input.userId);
}

/* ============================= CANCEL ================================= */

const CANCELLABLE: PrescriptionStatus[] = ['draft', 'issued', 'partially_dispensed'];

export async function cancelPrescription(
  prescriptionId: string,
  actor: { userId: string; role: string },
  reason?: string
): Promise<IPrescriptionDocument> {
  const rx = await Prescription.findById(prescriptionId);
  if (!rx) throw new AppError(404, 'الوصفة غير موجودة', 'PRESCRIPTION_NOT_FOUND');

  /* Authorization BEFORE state gate — unauthorized actors must never
     learn anything about lifecycle state (fail-closed) */
  const isPrescriber = await Doctor.exists({ _id: rx.doctor, user: actor.userId });
  const isAdmin = ['hospital_admin'].includes(actor.role);
  if (!isPrescriber && !isAdmin) {
    throw new AppError(403, 'غير مصرح — الإلغاء متاح للطبيب المعالج أو إدارة المستشفى', 'CANCEL_FORBIDDEN');
  }

  if (!CANCELLABLE.includes(rx.status)) {
    /* Throws the precise Arabic 409 for dispensed/cancelled sources */
    assertTransition(rx.status, 'cancelled');
  }

  /* Atomic guard: a concurrent dispense completing the last units wins over a
     racing cancel — matchedCount===0 means state moved underneath us */
  const cancelSet: Record<string, unknown> = {
    status: 'cancelled',
    isCancelled: true, // legacy mirror
    cancelledAt: new Date(),
    cancelledBy: actor.userId,
  };
  if (reason && String(reason).trim()) {
    cancelSet.cancelReason = String(reason).trim().slice(0, 500);
  }
  const result = await Prescription.updateOne(
    { _id: rx._id, status: { $in: CANCELLABLE } },
    { $set: cancelSet }
  );
  if (result.matchedCount === 0) {
    throw new AppError(409, 'تم تغيير حالة الوصفة للتو — حدّث البيانات وأعد المحاولة', 'DISPENSING_CONFLICT');
  }

  const fresh = await Prescription.findById(prescriptionId);
  return fresh as IPrescriptionDocument;
}

/* ============================= REPLACE ================================ */

export interface ReplaceInput {
  userId: string;
  items: unknown;
  notes?: string;
  replacementReason: string;
}

export async function replacePrescription(
  prescriptionId: string,
  input: ReplaceInput
): Promise<IPrescriptionDocument> {
  const { doctorId } = await assertPrescriber(input.userId);

  const original = await Prescription.findById(prescriptionId);
  if (!original) throw new AppError(404, 'الوصفة غير موجودة', 'PRESCRIPTION_NOT_FOUND');
  if (String(original.doctor) !== String(doctorId)) {
    throw new AppError(403, 'غير مصرح — الاستبدال متاح للطبيب المعالج فقط', 'REPLACE_NOT_PRESCRIBER');
  }
  assertTransition(original.status, 'cancelled');

  if (!input.replacementReason || !String(input.replacementReason).trim()) {
    throw new AppError(400, 'سبب الاستبدال مطلوب', 'REPLACEMENT_REASON_REQUIRED');
  }

  const items = await resolveItems(input.items);
  assertIssueReady(items);

  /* Guarded withdrawal of the original (never deleted) */
  const withdrawn = await Prescription.updateOne(
    { _id: original._id, status: { $in: DISPENSABLE_STATUSES } },
    {
      $set: {
        status: 'cancelled',
        isCancelled: true,
        cancelledAt: new Date(),
        cancelledBy: input.userId,
      },
    }
  );
  if (withdrawn.matchedCount === 0) {
    throw new AppError(409, 'تم تغيير حالة الوصفة للتو — حدّث البيانات وأعد المحاولة', 'DISPENSING_CONFLICT');
  }

  const replacement = await Prescription.create({
    patient: original.patient,
    doctor: doctorId,
    ...(original.appointment ? { appointment: original.appointment } : {}),
    ...(original.visit ? { visit: original.visit } : {}),
    items,
    notes: str(input.notes, 2000),
    status: 'issued',
    prescriptionNumber: await nextPrescriptionNumber(),
    issuedAt: new Date(),
    issuedBy: input.userId,
    replacedPrescriptionId: original._id,
    replacementReason: String(input.replacementReason).trim().slice(0, 500),
    createdBy: input.userId,
  });
  for (const it of replacement.items) it.remainingQuantity = it.quantity;
  await replacement.save();

  await linkEncounterPointers(replacement);
  void notifyPatientIssued(replacement);

  return replacement;
}

/* ============================== READS ================================= */

export function sanitizeForPatient(rx: IPrescriptionDocument): Record<string, unknown> {
  return {
    _id: rx._id,
    status: rx.status,
    prescriptionNumber: rx.prescriptionNumber,
    createdAt: rx.createdAt,
    issuedAt: rx.issuedAt,
    doctor: rx.doctor,
    appointment: rx.appointment,
    items: (rx.items || []).map((it) => ({
      _id: it._id,
      medication: it.medication,
      dosage: it.dosage,
      frequency: it.frequency,
      duration: it.duration,
      instructions: it.instructions,
      quantity: it.quantity,
      fullyDispensed: it.quantity - (it.remainingQuantity ?? it.quantity) >= it.quantity,
    })),
    isCancelled: rx.isCancelled,
    cancelReason: rx.cancelReason,
  };
}
