import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Payment from '../models/Payment';
import Patient from '../models/Patient';
import { AuthRequest } from '../types';
import { AppError } from '../services/invoiceService';
import { reverseCollection } from '../services/paymentService';
import { logAudit } from '../services/auditService';
import { getHospitalNames } from '../services/hospitalBranding';

export const listPayments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { q, invoiceId, patientId, method, status, from, to } = req.query;
    const query: Record<string, unknown> = {};

    if (q && String(q).trim()) {
      /* Numbers are system-generated codes (PAY-/RCPT-) — a CASE-SENSITIVE
         anchored prefix lets Mongo bound-scan the unique indexes. With 'i'
         the regex degenerates to a full index scan (proven at 300k rows). */
      const term = String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const orClauses: Record<string, unknown>[] = [
        { paymentNumber: { $regex: `^${term}` } },
        { receiptNumber: { $regex: `^${term}` } },
      ];
      if (mongoose.isValidObjectId(String(q).trim())) orClauses.push({ invoice: new mongoose.Types.ObjectId(String(q).trim()) });
      query.$or = orClauses;
    }
    if (invoiceId && mongoose.isValidObjectId(String(invoiceId))) query.invoice = invoiceId;
    if (patientId && mongoose.isValidObjectId(String(patientId))) query.patient = patientId;
    if (method && ['cash', 'card', 'bank_transfer', 'other'].includes(String(method))) query.method = method;
    if (status && ['completed', 'reversed'].includes(String(status))) query.status = status;

    const dateFilter: Record<string, Date> = {};
    if (from && !Number.isNaN(new Date(String(from)).getTime())) dateFilter.$gte = new Date(String(from));
    if (to && !Number.isNaN(new Date(String(to)).getTime())) {
      const end = new Date(String(to));
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(to))) end.setTime(end.getTime() + 24 * 3600 * 1000);
      dateFilter.$lte = end;
    }
    if (Object.keys(dateFilter).length) query.receivedAt = dateFilter;

    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

    const [payments, total] = await Promise.all([
      Payment.find(query)
        .populate('receivedBy', 'name')
        .populate('invoice', 'invoiceNumber total')
        .populate({ path: 'patient', select: 'mrn', populate: { path: 'user', select: 'name phone' } })
        .sort({ receivedAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Payment.countDocuments(query),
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

export const getPaymentById = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(400, 'معرف غير صالح');
    const payment = await Payment.findById(req.params.id)
      .populate('invoice', 'invoiceNumber total amountPaid balance')
      .populate('receivedBy', 'name')
      .populate({ path: 'patient', select: 'mrn', populate: { path: 'user', select: 'name phone' } });
    if (!payment) {
      res.status(404).json({ message: 'الدفعة غير موجودة' });
      return;
    }
    res.json({ success: true, payment });
  } catch (error) {
    next(error);
  }
};

/* Printable receipt payload — hospital identity + payment facts only.
   Access: staff with PAYMENTS_VIEW, or the patient who owns the payment
   (so patients can print their own receipt without a broad permission). */
export const getReceipt = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(400, 'معرف غير صالح');
    const payment = await Payment.findById(req.params.id)
      .populate('invoice', 'invoiceNumber total amountPaid balance')
      .populate('receivedBy', 'name')
      .populate({ path: 'patient', select: 'mrn nationalId user', populate: { path: 'user', select: 'name phone' } });
    if (!payment) {
      res.status(404).json({ message: 'الدفعة غير موجودة' });
      return;
    }

    const hasPermission = req.user?.permissions?.includes('payments.view');
    if (!hasPermission) {
      const ownPatient = await Patient.findOne({ user: req.user?.id }).select('_id').lean();
      const paymentPatientId = (payment.patient as unknown as { _id?: mongoose.Types.ObjectId } | null)?._id;
      if (!ownPatient || !paymentPatientId || String(ownPatient._id) !== String(paymentPatientId)) {
        res.status(403).json({ message: 'غير مصرح لك بعرض هذا الإيصال' });
        return;
      }
    }

    const patientUser = (payment.patient as unknown as { user?: { name?: string; phone?: string } }).user;
    const mrn = (payment.patient as unknown as { mrn?: string }).mrn || '';
    /* Receipt prints the name the hospital admin set in settings; the env
       override stays available for a receipt-specific display name. */
    const hospitalName = process.env.HOSPITAL_DISPLAY_NAME || (await getHospitalNames()).ar;

    res.json({
      success: true,
      receipt: {
        receiptNumber: payment.receiptNumber || payment.paymentNumber,
        issuedAt: new Date().toISOString(),
        hospitalName,
        currency: payment.currency,
        invoiceNumber: (payment.invoice as unknown as { invoiceNumber?: string })?.invoiceNumber,
        patientName: patientUser?.name || '',
        patientPhone: patientUser?.phone || '',
        mrn,
        amountPaid: payment.amount,
        method: payment.method,
        receivedAt: payment.receivedAt,
        receivedByName: ((payment.receivedBy as unknown as { name?: string }) || {}).name || '',
        referenceNumber: payment.referenceNumber,
        remainingBalance: (payment.invoice as unknown as { balance?: number })?.balance ?? 0,
      },
    });

    /* Receipt access is itself an auditable financial event */
    await logAudit(req, {
      action: 'receipt.viewed',
      resource: 'Payment',
      resourceId: String(payment._id),
      metadata: { receiptNumber: payment.receiptNumber, method: payment.method },
    });
  } catch (error) {
    next(error);
  }
};

/* Controlled correction of a wrongly-recorded collection.
   History stays immutable — the record is flagged and a compensating
   ledger entry is written. Permission: PAYMENTS_REVERSE (accountant/admin). */
export const reversePayment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');

    const result = await reverseCollection({
      paymentId: req.params.id,
      reason: req.body?.reason,
      actorUserId: String(req.user?.id),
    });

    await logAudit(req, {
      action: 'payments.reversed',
      resource: 'Payment',
      resourceId: String(result.payment._id),
      metadata: {
        paymentNumber: result.payment.paymentNumber,
        amount: result.payment.amount,
        invoiceId: String(result.invoice._id),
        invoiceStatusAfter: result.invoice.status,
        balanceAfter: result.invoice.balance,
      },
    });

    res.json({
      success: true,
      message: 'تم عكس التحصيل واستعادة رصيد الفاتورة',
      payment: result.payment,
      invoice: result.invoice,
    });
  } catch (error) {
    next(error);
  }
};
