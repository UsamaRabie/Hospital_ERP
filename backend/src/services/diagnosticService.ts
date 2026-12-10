import mongoose from 'mongoose';
import DiagnosticOrder, {
  CANCELLABLE_ORDER_STATUSES,
  IDiagnosticOrderDocument,
  DiagnosticDomain,
  DiagnosticPriority,
} from '../models/DiagnosticOrder';
import DiagnosticResult, {
  deriveLabValueFlag,
  IDiagnosticResultDocument,
  ILabValue,
} from '../models/DiagnosticResult';
import Service, { IServiceDocument } from '../models/Service';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import Visit from '../models/Visit';
import Invoice from '../models/Invoice';
import { AppError } from './invoiceService';
import {
  createInvoice,
  assignInvoiceNumber,
  issueInvoice,
} from './invoiceService';
import { nextLabOrderNumber, nextRadiologyOrderNumber, nextAccessionNumber } from './counterService';
import { assertDoctorPatientAccess } from './careAccess';
import { logAudit } from './auditService';
import type { AuthRequest } from '../types';
import { attachPatientNames } from '../utils/patientNames';

/* ============================================================
   Diagnostics service — Laboratory & Radiology lifecycle rules.
   Controllers stay thin; every state transition is an atomic
   guarded update so concurrent actors get exactly-one-winner
   semantics (§17) and retries never duplicate records (§18).
   ============================================================ */

export interface ActorContext {
  id: string;
  role: string;
}

/* Roles allowed to READ clinical result content (values/reports/notes).
   Reception/nurse see operational status only; accountants hold no
   diagnostics permission at all. Technicians are scoped by domain. */
/* stat-first queue ordering (numeric mirror of `priority`) */
const PRIORITY_WEIGHT: Record<DiagnosticPriority, number> = { routine: 0, urgent: 5, stat: 10 };

const CLINICAL_CONTENT_ROLES = new Set([
  'doctor',
  'hospital_admin',
  'lab_technician',
  'radiology_technician',
]);

function requireClinicalVisibility(actor: ActorContext, orderDomain: DiagnosticDomain): boolean {
  if (!CLINICAL_CONTENT_ROLES.has(actor.role)) return false;
  if (actor.role === 'lab_technician') return orderDomain === 'lab';
  if (actor.role === 'radiology_technician') return orderDomain === 'radiology';
  return true;
}

/* Exported for the controller's list sanitization */
export function requireClinicalVisibilityFor(actor: ActorContext, orderDomain: DiagnosticDomain): boolean {
  return requireClinicalVisibility(actor, orderDomain);
}

/* Technicians may only ever touch their own department's orders */
function assertDomainScope(actor: ActorContext, domain: DiagnosticDomain): void {
  if (actor.role === 'lab_technician' && domain !== 'lab') {
    throw new AppError(403, 'فني المختبر يتعامل مع طلبات المختبر فقط', 'DOMAIN_SCOPE_VIOLATION');
  }
  if (actor.role === 'radiology_technician' && domain !== 'radiology') {
    throw new AppError(403, 'فني الأشعة يتعامل مع طلبات الأشعة فقط', 'DOMAIN_SCOPE_VIOLATION');
  }
}

async function loadOrder(orderId: string): Promise<IDiagnosticOrderDocument> {
  if (!mongoose.isValidObjectId(orderId)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const order = await DiagnosticOrder.findById(orderId);
  if (!order) throw new AppError(404, 'الطلب التشخيصي غير موجود', 'ORDER_NOT_FOUND');
  return order;
}

async function resolveDoctorProfile(userId: string): Promise<string> {
  const doc = await Doctor.findOne({ user: userId }).select('_id');
  if (!doc) throw new AppError(403, 'لا يوجد ملف طبيب مرتبط بحسابك', 'DOCTOR_PROFILE_MISSING');
  return String(doc._id);
}

/* ---------------- CREATE ---------------- */

export interface CreateOrderInput {
  domain: DiagnosticDomain;
  patientId: string;
  doctorId?: string; // Doctor profile id — required when the actor is not a doctor
  visitId?: string;
  appointmentId?: string;
  priority?: DiagnosticPriority;
  clinicalIndication?: string;
  notes?: string;
  items: Array<{ serviceId: string; bodyPart?: string }>;
}

export async function createOrder(
  req: AuthRequest,
  actor: ActorContext,
  input: CreateOrderInput
): Promise<IDiagnosticOrderDocument> {
  if (!mongoose.isValidObjectId(input.patientId)) throw new AppError(400, 'معرف المريض غير صالح', 'INVALID_ID');

  /* Resolve the ordering doctor. Doctors always order under their own
     profile — identity comes from the session, never from the payload. */
  let doctorProfileId: string;
  if (input.doctorId) {
    if (!mongoose.isValidObjectId(input.doctorId)) throw new AppError(400, 'معرف الطبيب غير صالح', 'INVALID_ID');
    doctorProfileId = input.doctorId;
    if (actor.role === 'doctor') {
      // A doctor cannot place orders in another doctor's name
      const own = await resolveDoctorProfile(actor.id);
      if (own !== input.doctorId) throw new AppError(403, 'لا يمكن الطلب باسم طبيب آخر', 'NOT_AUTHORIZED');
    }
  } else {
    if (actor.role !== 'doctor') throw new AppError(400, 'تحديد الطبيب المعالج مطلوب', 'DOCTOR_REQUIRED');
    doctorProfileId = await resolveDoctorProfile(actor.id);
  }

  /* Clinical access: via the encounter when provided, otherwise the
     existing appointment-based access rule. Admins manage freely. */
  if (actor.role === 'doctor') {
    if (input.visitId) {
      const visit = await Visit.findOne({ _id: input.visitId, doctor: doctorProfileId, patient: input.patientId }).select('_id');
      if (!visit) throw new AppError(403, 'هذه الزيارة لا تخص هذا الطبيب والمريض', 'NOT_AUTHORIZED');
    } else {
      await assertDoctorPatientAccess(doctorProfileId, input.patientId);
    }
  }

  /* Services must exist, be active, and belong to the ordered domain.
     Prices are resolved server-side at billing time only — never here. */
  const ids = [...new Set(input.items.map((i) => i.serviceId))];
  const services = await Service.find({ _id: { $in: ids }, active: true }).lean<IServiceDocument[]>();
  const svcMap = new Map(services.map((s) => [String(s._id), s]));
  for (const item of input.items) {
    const svc = svcMap.get(String(item.serviceId));
    if (!svc) throw new AppError(400, 'إحدى الخدمات غير موجودة أو غير مفعلة', 'SERVICE_INACTIVE');
    if (input.domain === 'lab' && svc.category !== 'lab') {
      throw new AppError(400, `الخدمة ${svc.code} ليست ضمن تحاليل المختبر`, 'CATEGORY_MISMATCH');
    }
    if (input.domain === 'radiology' && svc.category !== 'imaging') {
      throw new AppError(400, `الخدمة ${svc.code} ليست ضمن الأشعة`, 'CATEGORY_MISMATCH');
    }
  }

  const orderNumber =
    input.domain === 'lab' ? await nextLabOrderNumber() : await nextRadiologyOrderNumber();

  const firstService = svcMap.get(String(input.items[0].serviceId))!;
  const order = await DiagnosticOrder.create({
    domain: input.domain,
    orderNumber,
    patient: input.patientId,
    visit: input.visitId || undefined,
    appointment: input.appointmentId || undefined,
    orderingDoctor: doctorProfileId,
    department: firstService.department || undefined,
    priority: input.priority || 'routine',
    priorityWeight: PRIORITY_WEIGHT[input.priority || 'routine'],
    clinicalIndication: input.clinicalIndication?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    items: input.items.map((i) => {
      const svc = svcMap.get(String(i.serviceId))!;
      return {
        service: svc._id as mongoose.Types.ObjectId,
        serviceCode: svc.code,
        serviceName: svc.name,
        bodyPart: i.bodyPart?.trim() || undefined,
      };
    }),
  });

  await logAudit(req, {
    action: 'diagnostics.order_created',
    resource: 'DiagnosticOrder',
    resourceId: String(order._id),
    metadata: { domain: order.domain, orderNumber, patientId: input.patientId, count: input.items.length },
  });
  return order;
}

/* ---------------- OPERATIONAL TRANSITIONS ---------------- */

export async function acceptOrder(req: AuthRequest, actor: ActorContext, orderId: string) {
  const existing = await loadOrder(orderId);
  assertDomainScope(actor, existing.domain);
  const updated = await DiagnosticOrder.findOneAndUpdate(
    { _id: orderId, status: 'ordered' },
    { $set: { status: 'accepted', acceptedAt: new Date(), acceptedBy: actor.id } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'حالة الطلب لا تسمح بالقبول', 'ORDER_STATE_CONFLICT');
  await logAudit(req, { action: 'diagnostics.order_accepted', resource: 'DiagnosticOrder', resourceId: orderId });
  return updated;
}

export async function collectSpecimen(
  req: AuthRequest,
  actor: ActorContext,
  orderId: string,
  data: { type: string; accessionNumber?: string; collectedAt?: Date; notes?: string }
) {
  const existing = await loadOrder(orderId);
  assertDomainScope(actor, existing.domain);
  if (existing.domain !== 'lab') {
    throw new AppError(400, 'العينات تخص طلبات المختبر فقط', 'SPECIMEN_NOT_APPLICABLE');
  }

  /* Idempotent retry: same accession AND type → return unchanged record.
     A different specimen type is a data-integrity conflict, never a retry. */
  if (existing.specimen) {
    const requested = data.accessionNumber?.trim().toUpperCase();
    const sameAccession = !requested || requested === existing.specimen.accessionNumber;
    const sameType = data.type.trim() === existing.specimen.type;
    if (sameAccession && sameType) return existing;
    throw new AppError(409, 'تم تسجيل عينة مختلفة لهذا الطلب مسبقاً', 'SPECIMEN_CONFLICT');
  }

  const accession = (data.accessionNumber?.trim() || (await nextAccessionNumber())).toUpperCase();
  const User = (await import('../models/User')).default;
  const collectorName = (await User.findById(actor.id).select('name'))?.name;

  const updated = await DiagnosticOrder.findOneAndUpdate(
    { _id: orderId, status: { $in: ['accepted', 'in_progress'] }, specimen: null },
    {
      $set: {
        specimen: {
          type: data.type.trim(),
          accessionNumber: accession,
          collectedAt: data.collectedAt || new Date(),
          collectedBy: actor.id,
          collectedByName: collectorName || undefined,
          notes: data.notes?.trim() || undefined,
        },
      },
    },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'تعذر تسجيل العينة — تم تسجيلها مسبقاً أو حالة الطلب غير مناسبة', 'SPECIMEN_CONFLICT');

  await logAudit(req, {
    action: 'diagnostics.specimen_collected',
    resource: 'DiagnosticOrder',
    resourceId: orderId,
    metadata: { accessionNumber: accession, specimenType: data.type },
  });
  return updated;
}

export async function startProcessing(req: AuthRequest, actor: ActorContext, orderId: string) {
  const existing = await loadOrder(orderId);
  assertDomainScope(actor, existing.domain);
  const updated = await DiagnosticOrder.findOneAndUpdate(
    { _id: orderId, status: 'accepted' },
    { $set: { status: 'in_progress', startedBy: actor.id } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'حالة الطلب لا تسمح ببدء التنفيذ', 'ORDER_STATE_CONFLICT');
  await logAudit(req, { action: 'diagnostics.order_started', resource: 'DiagnosticOrder', resourceId: orderId });
  return updated;
}

export async function markPerformed(req: AuthRequest, actor: ActorContext, orderId: string) {
  let existing = await loadOrder(orderId);
  assertDomainScope(actor, existing.domain);
  /* Radiology queue may jump accepted → performed; labs must have started */
  if (existing.status === 'accepted') existing = (await startProcessing(req, actor, orderId))!;
  else if (existing.status !== 'in_progress') {
    throw new AppError(409, 'حالة الطلب لا تسمح بتسجيل الإجراء', 'ORDER_STATE_CONFLICT');
  }

  const performerName =
    (await (await import('../models/User')).default.findById(actor.id).select('name'))?.name ?? undefined;

  const updated = await DiagnosticOrder.findOneAndUpdate(
    { _id: orderId, status: 'in_progress', performedAt: null },
    { $set: { performedAt: new Date(), performedBy: actor.id, performedByName: performerName } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'تم تسجيل إجراء هذا الطلب مسبقاً', 'ALREADY_PERFORMED');

  await logAudit(req, { action: 'diagnostics.performed', resource: 'DiagnosticOrder', resourceId: orderId });
  return updated;
}

export async function cancelOrder(
  req: AuthRequest,
  actor: ActorContext,
  orderId: string,
  reason: string
) {
  const existing = await loadOrder(orderId);
  assertDomainScope(actor, existing.domain);

  /* Doctors cancel only their own unperformed orders; admins any cancellable one */
  if (actor.role === 'doctor') {
    const own = await resolveDoctorProfile(actor.id);
    if (String(existing.orderingDoctor) !== own) throw new AppError(403, 'يمكنك إلغاء طلباتك فقط', 'NOT_AUTHORIZED');
  }

  if (['completed'].includes(existing.status) || existing.performedAt) {
    throw new AppError(409, 'تم تنفيذ الطلب — لا يمكن الإلغاء بعد التنفيذ، راجع سياسة التعديل', 'ALREADY_PERFORMED');
  }
  const finalized = await DiagnosticResult.exists({ order: orderId, status: { $in: ['final', 'amended'] } });
  if (finalized) throw new AppError(409, 'النتيجة نهائية — لا يمكن إلغاء الطلب', 'RESULT_FINALIZED');

  const updated = await DiagnosticOrder.findOneAndUpdate(
    { _id: orderId, status: { $in: CANCELLABLE_ORDER_STATUSES }, billedInvoice: null },
    {
      $set: {
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelledBy: actor.id,
        cancellationReason: reason.trim(),
      },
    },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'حالة الطلب لا تسمح بالإلغاء', 'ORDER_STATE_CONFLICT');

  await logAudit(req, {
    action: 'diagnostics.order_cancelled',
    resource: 'DiagnosticOrder',
    resourceId: orderId,
    metadata: { reason: reason.slice(0, 120) },
  });
  return updated;
}

/* ---------------- RESULT / REPORT LIFECYCLE ---------------- */

type LabValueInput = ILabValue;

export interface SubmitResultInput {
  values?: LabValueInput[];
  findings?: string;
  impression?: string;
  reportText?: string;
}

function buildLabValues(raw: LabValueInput[]): ILabValue[] {
  if (!raw.length) throw new AppError(400, 'قيم النتيجة مطلوبة', 'VALUES_REQUIRED');
  if (raw.length > 60) throw new AppError(400, 'عدد القيم كبير جداً', 'TOO_MANY_VALUES');
  return raw.map((v) => {
    if (!v.name?.trim()) throw new AppError(400, 'اسم كل قيمة مطلوب', 'VALUE_NAME_REQUIRED');
    const hasValue =
      typeof v.valueNumeric === 'number' ||
      (v.valueText !== undefined && v.valueText !== null && String(v.valueText).trim() !== '') ||
      typeof v.valueBoolean === 'boolean';
    if (!hasValue) throw new AppError(400, `قيمة التحليل «${v.name}» فارغة`, 'VALUE_EMPTY');
    return {
      ...v,
      name: v.name.trim(),
      valueText: v.valueText?.trim() || undefined,
      flag: deriveLabValueFlag(v),
    };
  });
}

/** Technician enters (or re-enters while still draft) the result content. */
export async function submitResult(
  req: AuthRequest,
  actor: ActorContext,
  orderId: string,
  input: SubmitResultInput
): Promise<IDiagnosticResultDocument> {
  const order = await loadOrder(orderId);
  assertDomainScope(actor, order.domain);

  const existing = await DiagnosticResult.findOne({ order: orderId });
  if (existing && existing.status !== 'draft') {
    throw new AppError(409, 'النتيجة نهائية — استخدم مسار التعديل الرسمي', 'RESULT_ALREADY_FINALIZED');
  }

  /* ORDERED ≠ PERFORMED ≠ RESULTED: entering a result requires the
     explicit perform step (§12) */
  if (order.status !== 'in_progress' || !order.performedAt) {
    throw new AppError(409, 'يجب تسجيل تنفيذ الإجراء قبل إدخال النتيجة', 'NOT_PERFORMED_YET');
  }

  const payload: Record<string, unknown> = {};
  if (order.domain === 'lab') {
    payload.values = buildLabValues(input.values || []);
  } else {
    if (!input.findings?.trim()) throw new AppError(400, 'وصف الموجودات مطلوب', 'FINDINGS_REQUIRED');
    payload.findings = input.findings.trim();
    payload.impression = input.impression?.trim() || undefined;
    payload.reportText = input.reportText?.trim() || undefined;
  }
  payload.enteredBy = actor.id;
  payload.enteredByName = ((await (await import('../models/User')).default.findById(actor.id).select('name'))?.name) || undefined;

  if (existing) {
    /* Idempotent draft re-entry: overwrite the mutable draft in place */
    Object.assign(existing, payload, { kind: order.domain });
    await existing.save();
    await logAudit(req, { action: 'diagnostics.result_updated_draft', resource: 'DiagnosticResult', resourceId: String(existing._id) });
    return existing;
  }

  const created = await DiagnosticResult.create({
    order: orderId,
    kind: order.domain,
    status: 'draft',
    currentVersion: 0,
    versions: [{ version: 0, ...(payload as object) }],
  });
  await logAudit(req, { action: 'diagnostics.result_created', resource: 'DiagnosticResult', resourceId: String(created._id) });
  return created;
}

export async function finalizeResult(req: AuthRequest, actor: ActorContext, orderId: string) {
  const order = await loadOrder(orderId);
  assertDomainScope(actor, order.domain);

  const result = await DiagnosticResult.findOne({ order: orderId });
  if (!result || result.status !== 'draft') {
    throw new AppError(409, 'لا توجد نتيجة مسودة لإعتمادها', 'NO_DRAFT_RESULT');
  }

  /* Exactly-one-winner: claiming the ORDER serializes concurrent finalizers
     AND closes the cancel race — the loser receives a deterministic 409. */
  const claimed = await DiagnosticOrder.findOneAndUpdate(
    { _id: orderId, status: 'in_progress' },
    { $set: { status: 'completed', completedAt: new Date() } },
    { new: true }
  );
  if (!claimed) throw new AppError(409, 'حالة الطلب تغيّرت للتو — أعد المحاولة', 'ORDER_STATE_CONFLICT');

  const finalized = await DiagnosticResult.findOneAndUpdate(
    { _id: result._id, status: 'draft' },
    {
      $set: {
        status: 'final',
        currentVersion: 1,
        finalizedAt: new Date(),
        'versions.0.version': 1,
        'versions.0.finalizedAt': new Date(),
      },
    },
    { new: true }
  );
  if (!finalized) {
    /* Practically unreachable after the order claim — kept as a safety net */
    await DiagnosticOrder.updateOne({ _id: orderId, status: 'completed', completedAt: { $exists: true } }, { $set: { status: 'in_progress', completedAt: null } });
    throw new AppError(409, 'تم اعتماد النتيجة للتو بواسطة جهة أخرى', 'RESULT_STATE_CONFLICT');
  }

  await logAudit(req, { action: 'diagnostics.result_finalized', resource: 'DiagnosticResult', resourceId: String(result._id) });
  /* Radiology reports reach the patient only after a doctor reviews them
     (see reviewResult). Lab results are released at finalize. */
  void notifyResultReady(String(order._id), order.domain === 'lab' ? 'both' : 'doctor');
  return finalized;
}

export async function amendResult(
  req: AuthRequest,
  actor: ActorContext,
  orderId: string,
  reason: string,
  input: SubmitResultInput
) {
  const order = await loadOrder(orderId);
  assertDomainScope(actor, order.domain);

  const result = await DiagnosticResult.findOne({ order: orderId });
  if (!result || !['final', 'amended'].includes(result.status)) {
    throw new AppError(409, 'لا يمكن تعديل نتيجة غير معتمدة', 'NO_FINAL_RESULT');
  }
  const seenVersion = result.currentVersion;

  const base = result.versions[result.versions.length - 1];
  const amenderName =
    ((await (await import('../models/User')).default.findById(actor.id).select('name'))?.name) || undefined;

  const nextEntry: Record<string, unknown> = {
    version: seenVersion + 1,
    enteredBy: actor.id,
    enteredByName: amenderName,
    finalizedAt: new Date(),
    amendmentReason: reason.trim(),
    amendedBy: actor.id,
    amendedByName: amenderName,
  };
  if (order.domain === 'lab') {
    nextEntry.values = input.values ? buildLabValues(input.values) : JSON.parse(JSON.stringify(base.values || []));
  } else {
    nextEntry.findings = input.findings?.trim() || base.findings;
    nextEntry.impression = input.impression?.trim() || base.impression;
    nextEntry.reportText = input.reportText?.trim() || base.reportText;
  }

  /* Single atomic claim+append on the optimistic version — simultaneous
     amendments resolve to exactly one winner with a deterministic 409 */
  const updated = await DiagnosticResult.findOneAndUpdate(
    { _id: result._id, currentVersion: seenVersion, status: { $in: ['final', 'amended'] } },
    {
      $push: { versions: nextEntry as never },
      $set: {
        currentVersion: seenVersion + 1,
        status: 'amended',
        finalizedAt: nextEntry.finalizedAt as Date,
      },
    },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'تم تعديل النتيجة للتو بواسطة جهة أخرى — أعد التحميل', 'AMEND_CONFLICT');

  await logAudit(req, {
    action: 'diagnostics.report_amended',
    resource: 'DiagnosticResult',
    resourceId: String(updated._id),
    metadata: { version: seenVersion + 1, reason: reason.slice(0, 120) },
  });
  return updated;
}

export async function reviewResult(
  req: AuthRequest,
  actor: ActorContext,
  orderId: string,
  notes?: string
) {
  const order = await loadOrder(orderId);
  if (actor.role === 'doctor') {
    const own = await resolveDoctorProfile(actor.id);
    if (String(order.orderingDoctor) !== own) {
      /* A reviewing doctor who did not order it still needs care access */
      await assertDoctorPatientAccess(own, String(order.patient));
    }
  }

  const result = await DiagnosticResult.findOneAndUpdate(
    { order: orderId, status: { $in: ['final', 'amended'] } },
    {
      $set: {
        reviewedBy: actor.id,
        reviewedByName:
          ((await (await import('../models/User')).default.findById(actor.id).select('name'))?.name) || undefined,
        reviewedAt: new Date(),
        doctorNotes: notes?.trim() || undefined,
      },
    },
    { new: true }
  );
  if (!result) throw new AppError(409, 'لا توجد نتيجة نهائية لمراجعتها', 'NO_FINAL_RESULT');

  await DiagnosticOrder.updateOne({ _id: orderId }, { $set: { reviewedAt: new Date() } });
  await logAudit(req, { action: 'diagnostics.result_reviewed', resource: 'DiagnosticResult', resourceId: String(result._id) });
  /* Review is what releases a radiology report to the patient. */
  if (order.domain !== 'lab') void notifyResultReady(String(order._id), 'patient');
  return result;
}

/* ---------------- BILLING BRIDGE (§12) ---------------- */

export async function invoiceFromOrder(req: AuthRequest, actor: ActorContext, orderId: string) {
  const order = await loadOrder(orderId);

  /* Cancelled orders can never become billable; ordering alone never bills */
  if (order.status === 'cancelled') throw new AppError(409, 'طلب ملغى — لا يمكن فوترة', 'ORDER_CANCELLED');
  if (!order.performedAt) throw new AppError(409, 'لم يتم تنفيذ الإجراء بعد — الفوترة بعد الأداء فقط', 'NOT_PERFORMED_YET');
  if (order.billedInvoice) {
    const inv = await Invoice.findById(order.billedInvoice).select('invoiceNumber total status');
    /* Idempotent: a billing retry returns the SAME invoice */
    if (inv && inv.status !== 'cancelled') return { invoice: inv, existed: true };
  }

  try {
    const invoice = await createInvoice({
      patientId: String(order.patient),
      diagnosticOrderId: String(order._id),
      items: order.items.map((i) => ({ serviceId: String(i.service), quantity: 1 })),
      notes: `فاتورة خدمات ${order.domain === 'lab' ? 'المختبر' : 'الأشعة'} ${order.orderNumber}`,
      actorId: actor.id,
    });
    const numbered = await assignInvoiceNumber(invoice);
    const issued = await issueInvoice(String(numbered._id), actor.id);
    await DiagnosticOrder.updateOne({ _id: orderId, billedInvoice: null }, { $set: { billedInvoice: issued._id } });
    await logAudit(req, {
      action: 'diagnostics.invoiced',
      resource: 'DiagnosticOrder',
      resourceId: orderId,
      metadata: { invoiceNumber: issued.invoiceNumber },
    });
    return { invoice: issued, existed: false };
  } catch (err) {
    /* Concurrent billing lost the partial-unique race → return the winner */
    const dup = err as { code?: number; message?: string };
    if (dup?.code === 11000) {
      const existing = await Invoice.findOne({ diagnosticOrder: orderId, status: { $ne: 'cancelled' } });
      if (existing) return { invoice: existing, existed: true };
    }
    throw err;
  }
}

/* ---------------- READ PATHS ---------------- */

export interface OrderListFilters {
  domain?: DiagnosticDomain | '';
  status?: string;
  priority?: string;
  patientId?: string;
  doctorId?: string;
  from?: Date;
  to?: Date;
  q?: string;
  page: number;
  limit: number;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function scopeQueryForActor(actor: ActorContext, filters: OrderListFilters) {
  const query: Record<string, unknown> = {};
  /* Domain scoping is mandatory for technicians (§14/§16) */
  if (actor.role === 'lab_technician') query.domain = 'lab';
  else if (actor.role === 'radiology_technician') query.domain = 'radiology';
  else if (filters.domain) query.domain = filters.domain;

  if (filters.status && DIAGNOSTIC_ALL_STATUSES.includes(filters.status as never)) query.status = filters.status;
  if (filters.priority && ['routine', 'urgent', 'stat'].includes(filters.priority)) query.priority = filters.priority;
  if (filters.patientId && mongoose.isValidObjectId(filters.patientId)) query.patient = filters.patientId;
  if (filters.doctorId && mongoose.isValidObjectId(filters.doctorId)) query.orderingDoctor = filters.doctorId;
  if (filters.from || filters.to) {
    (query.orderedAt as Record<string, unknown>) = {
      ...(filters.from ? { $gte: filters.from } : {}),
      ...(filters.to ? { $lte: filters.to } : {}),
    };
  }
  if (filters.q && String(filters.q).trim()) {
    /* System codes are stored UPPERCASE — a case-sensitive anchored prefix
       keeps the index bounds usable (Phase 6 receipt-search lesson).
       The domain predicate MUST be folded into every $or branch: as a
       sibling filter the planner degrades to a domain_1 walk + regex
       post-filter over the whole department (~500ms @100k rows). */
    const term = escapeRegex(String(filters.q).trim().toUpperCase());
    const scope = query.domain !== undefined ? { domain: query.domain } : {};
    const or: Record<string, unknown>[] = [
      { ...scope, orderNumber: { $regex: `^${term}` } },
      { ...scope, 'specimen.accessionNumber': { $regex: `^${term}` } },
    ];
    if (mongoose.isValidObjectId(String(filters.q).trim())) or.push({ _id: new mongoose.Types.ObjectId(String(filters.q).trim()) });
    if (query.domain !== undefined) delete query.domain;
    query.$or = or;
  }
  /* Doctors default to their own ordering history unless explicitly filtering */
  if (actor.role === 'doctor' && !query.orderingDoctor) {
    // left unfiltered on purpose — doctors browse department queues too;
    // clinical CONTENT visibility is enforced at read time per order.
  }
  return query;
}

const DIAGNOSTIC_ALL_STATUSES = ['ordered', 'accepted', 'in_progress', 'completed', 'cancelled'];

export async function listOrders(query: Record<string, unknown>, page: number, limit: number) {
  const skip = (page - 1) * limit;
  const [orders, total] = await Promise.all([
    DiagnosticOrder.find(query)
      .populate('patient', 'name mrn')
      .populate('orderingDoctor', 'user')
      .populate('department', 'name')
      .sort({ priorityWeight: -1, orderedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    DiagnosticOrder.countDocuments(query),
  ]);
  await attachPatientNames(orders as Array<{ patient?: unknown }>);
  return { orders, total, page, limit };
}

export async function getOrderDetailForActor(
  req: AuthRequest,
  actor: ActorContext,
  orderId: string
): Promise<{ order: IDiagnosticOrderDocument; result: IDiagnosticResultDocument | null; includeClinical: boolean }> {
  const order = await loadOrder(orderId);
  assertDomainScope(actor, order.domain);
  const includeClinical = requireClinicalVisibility(actor, order.domain);

  /* Patients reach their own results through dedicated endpoints with
     ownership checks — never through this staff path. */

  /* Financial reference: admins only — doctors stay clinically isolated
     from money (§15) and operational viewers get neither */
  const includeFinancial = actor.role === 'hospital_admin';
  const populated = await order.populate([
    { path: 'patient', select: 'name mrn user' },
    { path: 'orderingDoctor', select: 'user specialtyRef', populate: { path: 'user', select: 'name' } },
    { path: 'department', select: 'name' },
    ...(includeFinancial ? [{ path: 'billedInvoice', select: 'invoiceNumber total status' }] : []),
  ]);
  if (!includeFinancial) populated.billedInvoice = undefined;
  const result = await DiagnosticResult.findOne({ order: orderId });

  await logAudit(req, {
    action: includeClinical ? 'diagnostics.order_viewed' : 'diagnostics.order_viewed_operational',
    resource: 'DiagnosticOrder',
    resourceId: orderId,
  });
  return { order: populated, result, includeClinical };
}

/* Patient-facing bounded history (§9/§10) */
export async function listPatientFinalizedResults(patientId: string, page: number, limit: number) {
  const skip = (page - 1) * limit;
  const orders = await DiagnosticOrder.find({ patient: patientId })
    .sort({ orderedAt: -1 })
    .skip(skip)
    .limit(limit)
    .select('domain orderNumber items.serviceName status completedAt orderedAt')
    .lean();
  const total = await DiagnosticOrder.countDocuments({ patient: patientId });
  if (!orders.length) return { rows: [] as PatientResultRow[], total, page, limit };

  const results = await DiagnosticResult.find({
    order: { $in: orders.map((o) => o._id) },
    status: { $in: ['final', 'amended'] },
  })
    .select('order status currentVersion finalizedAt reviewedAt')
    .lean();

  const domainByOrder = new Map(orders.map((o) => [String(o._id), String(o.domain)]));
  /* A non-lab (radiology) report stays hidden from the patient until a doctor
     has reviewed it, see reviewResult. */
  const released = results.filter((r) => r.reviewedAt || domainByOrder.get(String(r.order)) === 'lab');
  const byOrder = new Map(released.map((r) => [String(r.order), r]));
  const rows: PatientResultRow[] = orders
    .filter((o) => byOrder.has(String(o._id)))
    .map((o) => {
      const r = byOrder.get(String(o._id))!;
      return {
        _id: o._id as mongoose.Types.ObjectId,
        domain: String(o.domain),
        orderNumber: String(o.orderNumber),
        items: ((o.items as unknown as Array<{ serviceName: string }>) || []).map((i) => ({ serviceName: i.serviceName })),
        status: String(o.status),
        completedAt: (o.completedAt as Date | null) ?? null,
        orderedAt: o.orderedAt as Date,
        resultStatus: r.status,
        version: r.currentVersion,
        finalizedAt: (r.finalizedAt as Date | undefined) ?? null,
      };
    });
  return { rows, total, page, limit };
}

export interface PatientResultRow {
  _id: mongoose.Types.ObjectId;
  domain: string;
  orderNumber: string;
  items: Array<{ serviceName: string }>;
  status: string;
  completedAt?: Date | null;
  orderedAt: Date;
  resultStatus: string;
  version: number;
  finalizedAt?: Date | null;
}

export async function getPatientResultDetail(patientUserId: string, orderId: string) {
  const patient = await Patient.findOne({ user: patientUserId }).select('_id');
  if (!patient) throw new AppError(404, 'الملف الطبي غير مرتبط بهذا الحساب', 'PATIENT_PROFILE_MISSING');
  /* Explicit ownership check — IDOR-safe by construction (§9/§16) */
  const order = await DiagnosticOrder.findOne({ _id: orderId, patient: patient._id });
  if (!order) throw new AppError(404, 'النتيجة غير موجودة', 'ORDER_NOT_FOUND');
  const result = await DiagnosticResult.findOne({
    order: orderId,
    status: { $in: ['final', 'amended'] },
  });
  if (!result) throw new AppError(404, 'لا توجد نتيجة نهائية بعد', 'NO_FINAL_RESULT');
  /* Non-lab reports are released to the patient only after a doctor review. */
  if (String(order.domain) !== 'lab' && !result.reviewedAt) {
    throw new AppError(409, 'التقرير قيد المراجعة الطبية ولم يُصدر بعد', 'RESULT_PENDING_REVIEW');
  }
  return { order: order.toJSON(), result: result.toJSON() };
}

/* ---------------- NOTIFICATIONS (§25) ---------------- */

async function notifyResultReady(orderId: string, audience: 'doctor' | 'patient' | 'both' = 'both'): Promise<void> {
  try {
    const order = await DiagnosticOrder.findById(orderId)
      .populate<{ patient: { user?: unknown } | null }>('patient', 'user')
      .populate<{ orderingDoctor: { user?: unknown } | null }>('orderingDoctor', 'user');
    if (!order) return;
    const { notify } = await import('./notificationService');
    const userIds: string[] = [];
    const pu = order.patient as unknown as { user?: mongoose.Types.ObjectId } | null;
    const du = order.orderingDoctor as unknown as { user?: mongoose.Types.ObjectId } | null;
    if (audience !== 'doctor' && pu?.user) userIds.push(String(pu.user));
    if (audience !== 'patient' && du?.user) userIds.push(String(du.user));
    if (!userIds.length) return;
    const title = order.domain === 'lab'
      ? 'نتيجة تحليل جاهزة'
      : (audience === 'patient' ? 'تقرير أشعة جاهز' : 'تقرير أشعة بانتظار المراجعة');
    await notify({
      userIds,
      type: 'system',
      title,
      message: `${title} — الطلب ${order.orderNumber}`,
      relatedId: String(order._id),
    });
  } catch {
    /* fire-and-forget: notification failure must never fail the workflow (§25) */
  }
}
