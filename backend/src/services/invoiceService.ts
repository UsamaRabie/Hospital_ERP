import mongoose from 'mongoose';
import Service, { IServiceDocument } from '../models/Service';
import Invoice, { IInvoiceDocument, IInvoiceItem } from '../models/Invoice';
import Patient from '../models/Patient';
import { computeInvoiceTotals, canTransition, derivePaymentStatusFrom, round2 } from './billingMath';
import { postInvoiceRevenue, postInvoiceJournal, withdrawInvoiceRevenue } from './revenueService';

/* Application/domain service for the Invoice lifecycle.
   Controllers stay thin; every money rule lives here. */

export class AppError extends Error {
  statusCode: number;
  code?: string;
  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

/* Discount policy is enforced where the catalog prices are known. Callers
   without the override permission may not exceed the configured cap. */
export interface DiscountCap {
  percent: number;
  allowOverride: boolean;
}

function assertDiscountWithinCap(totals: { subtotal: number; discount: number }, cap?: DiscountCap): void {
  if (!cap || cap.allowOverride) return;
  if (totals.subtotal <= 0) return;
  const allowed = Math.round(totals.subtotal * (cap.percent / 100) * 100) / 100;
  if (totals.discount > allowed + 0.009) {
    throw new AppError(
      403,
      `الخصم ${totals.discount} يتجاوز الحد المسموح ${cap.percent}% من إجمالي الفاتورة (${allowed}). الخصم الأعلى يحتاج موافقة مدير المستشفى.`,
      'DISCOUNT_ABOVE_CAP'
    );
  }
}

export interface CreateInvoiceInput {
  patientId: string;
  items: Array<{ serviceId: string; quantity: number; discount?: number; tax?: number }>;
  appointmentId?: string;
  visitId?: string;
  diagnosticOrderId?: string;
  notes?: string;
  invoiceDiscount?: number;
  actorId: string;
  discountCap?: DiscountCap;
}

async function loadCatalogServices(
  itemInputs: CreateInvoiceInput['items']
): Promise<Map<string, IServiceDocument>> {
  const ids = [...new Set(itemInputs.map((i) => i.serviceId))];
  const docs = await Service.find({ _id: { $in: ids } });
  const map = new Map<string, IServiceDocument>();
  docs.forEach((d) => map.set(String(d._id), d));
  for (const id of ids) {
    if (!map.has(id)) throw new AppError(400, `خدمة غير موجودة أو معرف غير صالح: ${id}`);
  }
  return map;
}

/* Prices ALWAYS come from the catalog — the client sends quantities only. */
export async function createInvoice(input: CreateInvoiceInput): Promise<IInvoiceDocument> {
  if (!input.items.length) throw new AppError(400, 'الفاتورة تحتاج بنداً واحداً على الأقل');

  /* One ACTIVE bill per encounter — mirror of the partial unique indexes,
     surfaced here as a friendly 409 instead of a raw duplicate-key error */
  if (input.appointmentId) {
    const dupAppointment = await Invoice.findOne({
      appointment: input.appointmentId,
      status: { $ne: 'cancelled' },
    }).select('invoiceNumber');
    if (dupAppointment) {
      throw new AppError(409, `يوجد فاتورة نشطة لهذا الموعد (${dupAppointment.invoiceNumber})`);
    }
  }
  if (input.visitId) {
    const dupVisit = await Invoice.findOne({
      visit: input.visitId,
      status: { $ne: 'cancelled' },
    }).select('invoiceNumber');
    if (dupVisit) {
      throw new AppError(409, `يوجد فاتورة نشطة لهذه الزيارة (${dupVisit.invoiceNumber})`);
    }
  }
  if (input.diagnosticOrderId) {
    const dupOrder = await Invoice.findOne({
      diagnosticOrder: input.diagnosticOrderId,
      status: { $ne: 'cancelled' },
    }).select('invoiceNumber');
    if (dupOrder) {
      throw new AppError(409, `يوجد فاتورة نشطة لهذا الطلب التشخيصي (${dupOrder.invoiceNumber})`, 'ORDER_ALREADY_BILLED');
    }
  }

  const [patient, services] = await Promise.all([
    Patient.findById(input.patientId),
    loadCatalogServices(input.items),
  ]);
  if (!patient) throw new AppError(404, 'المريض غير موجود');

  const rawItems = input.items.map((i) => ({
    quantity: i.quantity,
    unitPrice: services.get(i.serviceId)!.defaultPrice,
    discount: i.discount,
    tax: i.tax,
  }));
  const totals = computeInvoiceTotals(rawItems, input.invoiceDiscount);
  assertDiscountWithinCap(totals, input.discountCap);

  const items: IInvoiceItem[] = input.items.map((i, idx) => {
    const svc = services.get(i.serviceId)!;
    return {
      _id: new mongoose.Types.ObjectId(),
      service: svc._id as mongoose.Types.ObjectId,
      serviceCode: svc.code,
      serviceName: svc.name,
      quantity: i.quantity,
      unitPrice: svc.defaultPrice,
      discount: totals.items[idx].discount,
      tax: totals.items[idx].tax,
      total: totals.items[idx].total,
    };
  });

  return Invoice.create({
    /* No placeholder number: the unique index is SPARSE, so unnumbered drafts
       simply omit the field. A '' (or null) placeholder would let a single
       crashed creation block every future invoice insert. */
    patient: input.patientId,
    appointment: input.appointmentId || undefined,
    visit: input.visitId || undefined,
    diagnosticOrder: input.diagnosticOrderId || undefined,
    items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total,
    amountPaid: 0,
    balance: totals.total,
    status: 'draft',
    paymentStatus: 'unpaid',
    currency: 'EGP',
    notes: input.notes,
    createdBy: input.actorId,
    updatedBy: input.actorId,
  });
}

/* Numbering happens after creation but before the doc is ever returned:
   we create with a temp unique value then immediately assign the real
   sequence — keeps the unique index meaningful without holding a lock
   across two awaits during validation-heavy paths. */
export async function assignInvoiceNumber(invoice: IInvoiceDocument): Promise<IInvoiceDocument> {
  const { nextInvoiceNumber } = await import('./counterService');
  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      invoice.invoiceNumber = await nextInvoiceNumber();
      return await invoice.save();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

export async function issueInvoice(invoiceId: string, actorId: string): Promise<IInvoiceDocument> {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');
  if (!invoice.invoiceNumber) throw new AppError(500, 'الفاتورة بلا رقم تسلسلي — تعذر الإصدار');
  if (!canTransition(invoice.status, 'issued')) {
    throw new AppError(409, `لا يمكن إصدار فاتورة بحالة ${invoice.status}`);
  }
  invoice.status = 'issued';
  invoice.issuedAt = new Date();
  invoice.updatedBy = new mongoose.Types.ObjectId(actorId);
  const issued = await invoice.save();
  /* Revenue is recognised here and only here — the invoice is the source of
     truth for hospital income, never the appointment. Two records, kept in
     step: the operational revenue row and the GL accrual journal. */
  await postInvoiceRevenue(issued, actorId);
  await postInvoiceJournal(issued, actorId);
  return issued;
}

export async function cancelInvoice(
  invoiceId: string,
  reason: string,
  actorId: string
): Promise<IInvoiceDocument> {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');
  if (invoice.amountPaid > 0) {
    throw new AppError(409, 'لا يمكن إلغاء فاتورة استلمت دفعات — راجع المحاسب');
  }
  if (!canTransition(invoice.status, 'cancelled')) {
    throw new AppError(409, `لا يمكن إلغاء فاتورة بحالة ${invoice.status}`);
  }
  invoice.status = 'cancelled';
  invoice.cancelledAt = new Date();
  invoice.cancelReason = reason;
  invoice.updatedBy = new mongoose.Types.ObjectId(actorId);
  const cancelled = await invoice.save();
  /* Reverse the GL accrual (the books keep the trail) and withdraw the
     operational revenue row so cancelled bills never count as income. */
  await withdrawInvoiceRevenue(cancelled, reason, actorId);
  return cancelled;
}

export async function deleteDraftInvoice(invoiceId: string): Promise<void> {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');
  if (invoice.status !== 'draft') throw new AppError(409, 'يمكن حذف المسودات فقط');
  await invoice.deleteOne();
}

/* Editable while draft only — issued/paid invoices are historical documents.
   All fields optional: absent fields keep their current values. */
export interface UpdateDraftInput {
  patientId?: string;
  items?: CreateInvoiceInput['items'];
  appointmentId?: string;
  visitId?: string;
  notes?: string;
  invoiceDiscount?: number;
  discountCap?: DiscountCap;
}

export async function updateDraftInvoice(
  invoiceId: string,
  input: UpdateDraftInput,
  actorId: string
): Promise<IInvoiceDocument> {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');
  if (invoice.status !== 'draft') {
    throw new AppError(409, 'لا يمكن تعديل فاتورة تم إصدارها — السجل المالي محفوظ');
  }

  if (input.patientId && input.patientId !== String(invoice.patient)) {
    const exists = await Patient.findById(input.patientId);
    if (!exists) throw new AppError(404, 'المريض غير موجود');
    invoice.patient = new mongoose.Types.ObjectId(input.patientId);
  }

  if (input.items?.length) {
    const services = await loadCatalogServices(input.items);
    const rawItems = input.items.map((i) => ({
      quantity: i.quantity,
      unitPrice: services.get(i.serviceId)!.defaultPrice,
      discount: i.discount,
      tax: i.tax,
    }));

    /* Preserve the invoice-level discount unless the caller resends one:
       existing discount − Σ(item discounts) isolates the level component. */
    const previousLevelDiscount =
      invoice.discount - round2Sum(invoice.items.map((it) => it.discount));
    const levelDiscount =
      input.invoiceDiscount ?? Math.max(round2(previousLevelDiscount), 0);
    const finalTotals = computeInvoiceTotals(rawItems, levelDiscount);
    assertDiscountWithinCap(finalTotals, input.discountCap);

    invoice.items = input.items.map((i, idx) => {
      const svc = services.get(i.serviceId)!;
      return {
        _id: new mongoose.Types.ObjectId(),
        service: svc._id as mongoose.Types.ObjectId,
        serviceCode: svc.code,
        serviceName: svc.name,
        quantity: i.quantity,
        unitPrice: svc.defaultPrice,
        discount: finalTotals.items[idx].discount,
        tax: finalTotals.items[idx].tax,
        total: finalTotals.items[idx].total,
      };
    });
    invoice.subtotal = finalTotals.subtotal;
    invoice.discount = finalTotals.discount;
    invoice.tax = finalTotals.tax;
    invoice.total = finalTotals.total;
    invoice.balance = finalTotals.total;
    invoice.paymentStatus = derivePaymentStatusFrom(invoice.amountPaid, finalTotals.total);
  }

  if (input.notes !== undefined) invoice.notes = input.notes;
  if (input.appointmentId !== undefined) invoice.appointment = input.appointmentId ? new mongoose.Types.ObjectId(input.appointmentId) : undefined;
  if (input.visitId !== undefined) invoice.visit = input.visitId ? new mongoose.Types.ObjectId(input.visitId) : undefined;

  invoice.updatedBy = new mongoose.Types.ObjectId(actorId);
  return invoice.save();
}

function round2Sum(values: number[]): number {
  const sum = values.reduce((s, v) => s + v, 0);
  return Math.round((sum + Number.EPSILON) * 100) / 100;
}

export interface InvoiceFromVisitResult {
  invoice: IInvoiceDocument;
  existed: boolean;
  warnings: string[];
}

/**
 * "Create invoice from visit" — the clinical→billing bridge (Phase 5).
 *
 * Idempotency contract:
 *   1. An ACTIVE invoice already linked to this visit → returned as-is.
 *   2. An active invoice linked to the visit's appointment (checkout flow)
 *      → 409; one encounter, one bill — reception uses that invoice instead.
 *   3. Otherwise a draft is created ONCE from the visit's performed services,
 *      priced server-side from the CURRENT catalog (inactive services remain
 *      billable at their current price; deleted services are skipped with a
 *      warning). Numbering happens immediately so retries can't fork numbers.
 *
 * DB-level guard: partial unique index on invoices.visit for non-cancelled
 * documents makes duplicate generation impossible even under races.
 */
export async function createInvoiceFromVisit(
  visitId: string,
  actorId: string
): Promise<InvoiceFromVisitResult> {
  if (!mongoose.isValidObjectId(visitId)) throw new AppError(400, 'معرف زيارة غير صالح');

  const existingByVisit = await Invoice.findOne({
    visit: visitId,
    status: { $ne: 'cancelled' },
  });
  if (existingByVisit) return { invoice: existingByVisit, existed: true, warnings: [] };

  const { default: Visit } = await import('../models/Visit');
  const visit = await Visit.findById(visitId);
  if (!visit) throw new AppError(404, 'الزيارة غير موجودة');
  if (visit.status !== 'completed') {
    /* Billing a moving target invites disputes — complete documentation first */
    throw new AppError(409, 'لا يمكن إصدار فاتورة قبل إكمال الزيارة طبياً');
  }

  if (visit.appointment) {
    const existingByAppointment = await Invoice.findOne({
      appointment: visit.appointment,
      status: { $ne: 'cancelled' },
    });
    if (existingByAppointment) {
      throw new AppError(
        409,
        `يوجد فاتورة مرتبطة بموعد هذه الزيارة (${existingByAppointment.invoiceNumber}) — استخدمها للتحصيل`
      );
    }
  }

  if (!visit.performedServices.length) {
    throw new AppError(409, 'لا توجد خدمات منفذة على هذه الزيارة لإصدار فاتورة منها');
  }

  const warnings: string[] = [];
  const serviceIds = visit.performedServices.map((p) => p.service);
  const catalogDocs = await Service.find({ _id: { $in: serviceIds } }).select('code name defaultPrice');
  const catalogMap = new Map<string, IServiceDocument>();
  catalogDocs.forEach((d) => catalogMap.set(String(d._id), d));

  const items: IInvoiceItem[] = [];
  const rawItems: Array<{ quantity: number; unitPrice: number }> = [];
  for (const performed of visit.performedServices) {
    const svc = catalogMap.get(String(performed.service));
    if (!svc) {
      /* Deleted from catalog entirely — cannot price responsibly */
      warnings.push(`تم تجاهل خدمة محذوفة من الكتالوج: ${performed.serviceName}`);
      continue;
    }
    rawItems.push({ quantity: performed.quantity, unitPrice: svc.defaultPrice });
    items.push({
      _id: new mongoose.Types.ObjectId(),
      service: svc._id as mongoose.Types.ObjectId,
      serviceCode: svc.code,
      serviceName: svc.name,
      quantity: performed.quantity,
      unitPrice: svc.defaultPrice,
      discount: 0,
      tax: 0,
      total: 0, // filled below
    });
  }

  if (!items.length) {
    throw new AppError(409, 'كل الخدمات المنفذة محذوفة من الكتالوج — أنشئ الفاتورة يدوياً');
  }

  const totals = computeInvoiceTotals(rawItems, 0);
  items.forEach((item, idx) => {
    item.total = totals.items[idx].total;
  });

  let invoice = await createInvoice({
    patientId: String(visit.patient),
    items: items.map((i) => ({ serviceId: String(i.service), quantity: i.quantity })),
    appointmentId: visit.appointment ? String(visit.appointment) : undefined,
    visitId,
    notes: `فاتورة من زيارة ${String(visit._id)}`,
    actorId,
  });

  /* createInvoice re-resolves prices itself; item totals were computed above
     from identical inputs, but keep single source of truth by recomputing via
     the created document's persisted values (already correct). Clinical data
     is final at completion → number AND issue immediately so reception can
     collect payment without an extra confirmation hop. */
  invoice = await assignInvoiceNumber(invoice);
  invoice = await issueInvoice(String(invoice._id), actorId);

  return { invoice, existed: false, warnings };
}
