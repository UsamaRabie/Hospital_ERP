import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Invoice from '../models/Invoice';
import Patient from '../models/Patient';
import Payment from '../models/Payment';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';
import {
  AppError,
  createInvoice,
  issueInvoice,
  cancelInvoice,
  deleteDraftInvoice,
  updateDraftInvoice,
} from '../services/invoiceService';
import { recordPayment } from '../services/paymentService';
import { config } from '../config/env';
import { PERMISSIONS } from '../constants/permissions';

/* Discount policy per caller: staff without invoices.discount_override may only
   discount up to the configured cap, so no single receptionist can zero a bill. */
function discountCapFor(req: AuthRequest): { percent: number; allowOverride: boolean } {
  return {
    percent: config.discountCapPercent,
    allowOverride: (req.user?.permissions || []).includes(PERMISSIONS.INVOICES_DISCOUNT_OVERRIDE),
  };
}

const PAYMENT_METHODS = ['cash', 'card', 'bank_transfer', 'other'] as const;

interface ItemInput {
  serviceId?: unknown;
  quantity?: unknown;
  discount?: unknown;
  tax?: unknown;
}

/* Strict item parsing — client sends serviceId + quantity (+optional line
   discount/tax). Prices come exclusively from the catalog. */
function parseItems(raw: unknown): Array<{ serviceId: string; quantity: number; discount?: number; tax?: number }> {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) {
    throw new AppError(400, 'بنود الفاتورة مطلوبة (1-100 بند)');
  }
  return raw.map((entry, idx) => {
    const item = entry as ItemInput;
    if (!item.serviceId || typeof item.serviceId !== 'string' || !mongoose.isValidObjectId(item.serviceId)) {
      throw new AppError(400, `البند ${idx + 1}: معرف الخدمة غير صالح`);
    }
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) {
      throw new AppError(400, `البند ${idx + 1}: الكمية يجب أن تكون عدداً صحيحاً بين 1 و 1000`);
    }
    const discount = item.discount === undefined ? undefined : Number(item.discount);
    if (discount !== undefined && (!Number.isFinite(discount) || discount < 0)) {
      throw new AppError(400, `البند ${idx + 1}: خصم غير صالح`);
    }
    const tax = item.tax === undefined ? undefined : Number(item.tax);
    if (tax !== undefined && (!Number.isFinite(tax) || tax < 0)) {
      throw new AppError(400, `البند ${idx + 1}: ضريبة غير صالحة`);
    }
    return { serviceId: item.serviceId as string, quantity: qty, discount, tax };
  });
}

async function assertPatientExists(patientId: string): Promise<void> {
  if (!mongoose.isValidObjectId(patientId)) throw new AppError(400, 'معرف المريض غير صالح');
  const exists = await Patient.findById(patientId).select('_id');
  if (!exists) throw new AppError(404, 'المريض غير موجود');
}

export const createInvoiceHandler = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as Record<string, unknown>;
    await assertPatientExists(String(body.patientId));
    const items = parseItems(body.items);

    let created = await createInvoice({
      patientId: String(body.patientId),
      items,
      appointmentId:
        body.appointmentId && mongoose.isValidObjectId(String(body.appointmentId))
          ? String(body.appointmentId)
          : undefined,
      visitId:
        body.visitId && mongoose.isValidObjectId(String(body.visitId)) ? String(body.visitId) : undefined,
      notes: typeof body.notes === 'string' ? body.notes.slice(0, 2000) : undefined,
      invoiceDiscount: Number.isFinite(Number(body.invoiceDiscount)) ? Math.max(Number(body.invoiceDiscount), 0) : 0,
      actorId: req.user!.id,
      discountCap: discountCapFor(req),
    });
    created = await created.populate('patient', 'mrn');

    /* Sequential server-generated number — atomic counter, concurrency-safe */
    const { nextInvoiceNumber } = await import('../services/counterService');
    let saved: typeof created | null = null;
    for (let attempt = 0; attempt < 5 && !saved; attempt++) {
      created.invoiceNumber = await nextInvoiceNumber();
      try {
        saved = await created.save();
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }
    if (!saved) throw new AppError(500, 'تعذر توليد رقم الفاتورة');

    await logAudit(req, {
      action: 'invoices.create',
      resource: 'Invoice',
      resourceId: String(saved._id),
      metadata: { invoiceNumber: saved.invoiceNumber, total: saved.total, itemsCount: saved.items.length, discount: saved.discount },
    });

    res.status(201).json({ success: true, invoice: saved });
  } catch (error) {
    next(error);
  }
};

export const updateInvoiceHandler = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as Record<string, unknown>;
    const updated = await updateDraftInvoice(
      req.params.id,
      {
        patientId: body.patientId ? String(body.patientId) : undefined,
        items: body.items ? parseItems(body.items) : undefined,
        appointmentId: body.appointmentId === undefined ? undefined : String(body.appointmentId),
        visitId: body.visitId === undefined ? undefined : String(body.visitId),
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 2000) : undefined,
        invoiceDiscount:
          body.invoiceDiscount !== undefined && Number.isFinite(Number(body.invoiceDiscount))
            ? Math.max(Number(body.invoiceDiscount), 0)
            : undefined,
        discountCap: discountCapFor(req),
      },
      req.user!.id
    );

    await logAudit(req, {
      action: 'invoices.update_draft',
      resource: 'Invoice',
      resourceId: String(updated._id),
      metadata: { invoiceNumber: updated.invoiceNumber, discount: updated.discount, total: updated.total },
    });

    res.json({ success: true, invoice: updated });
  } catch (error) {
    next(error);
  }
};

export const listInvoices = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { q, patientId, status, paymentStatus, appointmentId, from, to } = req.query;
    const query: Record<string, unknown> = {};

    /* Case-sensitive anchored prefix — invoice numbers are generated codes;
       case-insensitive regex would full-scan the unique index */
    if (q && String(q).trim()) query.invoiceNumber = { $regex: `^${String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` };
    if (patientId && mongoose.isValidObjectId(String(patientId))) query.patient = patientId;
    if (appointmentId && mongoose.isValidObjectId(String(appointmentId))) query.appointment = appointmentId;
    if (status && ['draft', 'issued', 'partially_paid', 'paid', 'cancelled'].includes(String(status))) {
      query.status = status;
    }
    if (paymentStatus && ['unpaid', 'partial', 'paid'].includes(String(paymentStatus))) {
      query.paymentStatus = paymentStatus;
    }
    const dateFilter: Record<string, Date> = {};
    if (from && !Number.isNaN(new Date(String(from)).getTime())) dateFilter.$gte = new Date(String(from));
    if (to && !Number.isNaN(new Date(String(to)).getTime())) {
      const end = new Date(String(to));
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(to))) end.setTime(end.getTime() + 24 * 3600 * 1000);
      dateFilter.$lte = end;
    }
    if (Object.keys(dateFilter).length) query.createdAt = dateFilter;

    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

    const [invoices, total] = await Promise.all([
      Invoice.find(query)
        .populate('patient', 'mrn')
        .populate({ path: 'patient', populate: { path: 'user', select: 'name phone' } })
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Invoice.countDocuments(query),
    ]);

    res.json({
      success: true,
      invoices,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getInvoiceById = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('patient', 'mrn')
      .populate({ path: 'patient', populate: { path: 'user', select: 'name phone' } })
      .populate('createdBy', 'name');
    if (!invoice) {
      res.status(404).json({ message: 'الفاتورة غير موجودة' });
      return;
    }

    const payments = await Payment.find({ invoice: invoice._id, status: 'completed' }).sort({ receivedAt: 1 });

    res.json({ success: true, invoice, payments });
  } catch (error) {
    next(error);
  }
};

export const issueInvoiceHandler = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const invoice = await issueInvoice(req.params.id, req.user!.id);
    await logAudit(req, {
      action: 'invoices.issue',
      resource: 'Invoice',
      resourceId: String(invoice._id),
      metadata: { invoiceNumber: invoice.invoiceNumber, total: invoice.total },
    });
    res.json({ success: true, invoice });
  } catch (error) {
    next(error);
  }
};

export const cancelInvoiceHandler = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const reason = String((req.body as Record<string, unknown>).reason || '').trim();
    if (!reason) throw new AppError(400, 'سبب الإلغاء مطلوب');
    const invoice = await cancelInvoice(req.params.id, reason.slice(0, 500), req.user!.id);
    await logAudit(req, {
      action: 'invoices.cancel',
      resource: 'Invoice',
      resourceId: String(invoice._id),
      metadata: { invoiceNumber: invoice.invoiceNumber, reason },
    });
    res.json({ success: true, invoice });
  } catch (error) {
    next(error);
  }
};

export const deleteInvoiceHandler = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    await deleteDraftInvoice(req.params.id);
    await logAudit(req, {
      action: 'invoices.delete_draft',
      resource: 'Invoice',
      resourceId: req.params.id,
    });
    res.json({ success: true, message: 'تم حذف المسودة' });
  } catch (error) {
    next(error);
  }
};

export const createPaymentForInvoice = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const body = req.body as Record<string, unknown>;
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      throw new AppError(400, 'قيمة الدفعة غير صالحة');
    }
    const method = String(body.method || '');
    if (!(PAYMENT_METHODS as readonly string[]).includes(method)) {
      throw new AppError(400, 'طريقة دفع غير مدعومة');
    }

    /* receivedBy ALWAYS comes from the authenticated user — never the client */
    const result = await recordPayment({
      invoiceId: req.params.id,
      amount,
      method: method as (typeof PAYMENT_METHODS)[number],
      referenceNumber: typeof body.referenceNumber === 'string' ? body.referenceNumber.slice(0, 100) : undefined,
      notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : undefined,
      idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey.slice(0, 100) : undefined,
      receivedByUserId: req.user!.id,
    });

    await logAudit(req, {
      action: 'payments.create',
      resource: 'Payment',
      resourceId: String(result.payment._id),
      metadata: {
        paymentNumber: result.payment.paymentNumber,
        invoiceNumber: result.invoice.invoiceNumber,
        amount: result.payment.amount,
        method: result.payment.method,
      },
    });

    res.status(201).json({
      success: true,
      payment: result.payment,
      invoice: {
        _id: result.invoice._id,
        invoiceNumber: result.invoice.invoiceNumber,
        total: result.invoice.total,
        amountPaid: result.invoice.amountPaid,
        balance: result.invoice.balance,
        status: result.invoice.status,
        paymentStatus: result.invoice.paymentStatus,
      },
    });
  } catch (error) {
    next(error);
  }
};

/* ===== Patient self-service (own financial documents only) ===== */

async function resolveOwnPatientId(req: AuthRequest): Promise<string> {
  const patient = await Patient.findOne({ user: req.user!.id }).select('_id');
  if (!patient) throw new AppError(404, 'لا يوجد ملف مريض مرتبط بحسابك');
  return String(patient._id);
}

export const getMyInvoices = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patientId = await resolveOwnPatientId(req);
    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);

    const [invoices, total] = await Promise.all([
      Invoice.find({ patient: patientId })
        .select('-updatedBy')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Invoice.countDocuments({ patient: patientId }),
    ]);
    res.json({
      success: true,
      invoices,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getMyPayments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patientId = await resolveOwnPatientId(req);
    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);

    const [payments, total] = await Promise.all([
      Payment.find({ patient: patientId })
        .populate('invoice', 'invoiceNumber total')
        .sort({ receivedAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Payment.countDocuments({ patient: patientId }),
    ]);
    res.json({
      success: true,
      payments,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};
