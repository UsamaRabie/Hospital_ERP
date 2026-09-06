import { Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import Dispensing from '../models/Dispensing';
import Prescription from '../models/Prescription';
import Patient from '../models/Patient';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';
import { AppError } from '../services/invoiceService';
import { dispensePrescription, cancelDispensing } from '../services/dispensingService';
import { parsePagination, paginationMeta } from '../utils/pagination';

/* Pharmacy operations: queue + dispensing lifecycle. */

/** GET /api/pharmacy/queue?status=issued|partially_dispensed|dispensed|cancelled */
export const getPharmacyQueue = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);

    const query: Record<string, unknown> = {};
    const statusParam = String(req.query.status || '').trim();
    if (statusParam && ['issued', 'partially_dispensed', 'dispensed', 'cancelled', 'draft'].includes(statusParam)) {
      query.status = statusParam;
    } else {
      /* Default queue: actionable prescriptions only */
      query.status = { $in: ['issued', 'partially_dispensed'] };
    }

    if (req.query.doctorId && Types.ObjectId.isValid(String(req.query.doctorId))) {
      query.doctor = req.query.doctorId;
    }
    if (req.query.patientId && Types.ObjectId.isValid(String(req.query.patientId))) {
      query.patient = req.query.patientId;
    }

    const q = String(req.query.q || '').trim();
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const or: Record<string, unknown>[] = [
        { prescriptionNumber: new RegExp(escaped, 'i') },
      ];
      const patientsByMrn = await Patient.find({
        mrn: new RegExp(`^${escaped}$`, 'i'),
      })
        .select('_id')
        .limit(50);
      if (patientsByMrn.length > 0) {
        or.push({ patient: { $in: patientsByMrn.map((p) => p._id) } });
      }
      query.$or = or;
    }

    if (req.query.dateFrom || req.query.dateTo) {
      query.createdAt = {};
      if (req.query.dateFrom) (query.createdAt as any).$gte = new Date(String(req.query.dateFrom));
      if (req.query.dateTo) {
        const to = new Date(String(req.query.dateTo));
        to.setHours(23, 59, 59, 999);
        (query.createdAt as any).$lte = to;
      }
    }

    const [docs, total] = await Promise.all([
      Prescription.find(query)
        .sort({ issuedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({ path: 'patient', select: 'mrn user', populate: { path: 'user', select: 'name phone' } })
        .populate({ path: 'doctor', select: 'user', populate: { path: 'user', select: 'name' } }),
      Prescription.countDocuments(query),
    ]);

    /* Batched dispensing totals — single aggregate over the page (no N+1) */
    const rxIds = docs.map((d) => d._id);
    const totalsMap = new Map<string, number>();
    if (rxIds.length > 0) {
      const totals = await Dispensing.aggregate([
        { $match: { prescriptionId: { $in: rxIds }, status: 'completed' } },
        { $unwind: '$items' },
        {
          $group: {
            _id: { prescriptionId: '$prescriptionId', itemId: '$items.prescriptionItemId' },
            dispensed: { $sum: '$items.dispensedQuantity' },
          },
        },
      ]);
      for (const t of totals) {
        const key = String((t._id as any).prescriptionId);
        totalsMap.set(key, (totalsMap.get(key) || 0) + t.dispensed);
      }
    }

    const prescriptions = docs.map((d: any) => {
      const plain = d.toObject();
      const totalPrescribed = (d.items || []).reduce(
        (s: number, i: any) => s + (i.quantity ?? 0),
        0
      );
      plain.dispensedTotal = totalsMap.get(String(d._id)) || 0;
      plain.prescribedTotal = totalPrescribed;
      return plain;
    });

    res.json({
      success: true,
      prescriptions,
      pagination: paginationMeta({ page, limit, skip }, total),
    });
  } catch (error) {
    next(error);
  }
};

/** POST /api/pharmacy/prescriptions/:rxId/dispense */
export const dispenseFromPrescription = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { lines, idempotencyKey, notes, branchId } = req.body;

    const result = await dispensePrescription({
      prescriptionId: req.params.rxId,
      pharmacistUserId: String(req.user?.id),
      branchId: branchId ? String(branchId) : undefined,
      lines: Array.isArray(lines) ? lines : [],
      idempotencyKey: idempotencyKey ? String(idempotencyKey).slice(0, 100) : undefined,
      notes,
    });

    if (!result.duplicate) {
      await logAudit(req, {
        action: 'dispensing.created',
        resource: 'Dispensing',
        resourceId: String(result.dispensing._id),
        metadata: {
          prescriptionId: req.params.rxId,
          items: result.dispensing.items.length,
          duplicate: false,
        },
      });
    }

    res.status(result.duplicate ? 200 : 201).json({
      success: true,
      duplicate: result.duplicate,
      dispensing: result.dispensing,
    });
  } catch (error) {
    next(error);
  }
};

/** GET /api/pharmacy/dispensing — history list (paginated) */
export const listDispensings = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const query: Record<string, unknown> = {};

    if (req.query.prescriptionId && Types.ObjectId.isValid(String(req.query.prescriptionId))) {
      query.prescriptionId = req.query.prescriptionId;
    }
    if (req.query.patientId && Types.ObjectId.isValid(String(req.query.patientId))) {
      query.patientId = req.query.patientId;
    }
    const statusParam = String(req.query.status || '');
    if (['completed', 'cancelled'].includes(statusParam)) query.status = statusParam;

    const [docs, total] = await Promise.all([
      Dispensing.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('dispensedBy', 'name'),
      Dispensing.countDocuments(query),
    ]);

    res.json({ success: true, dispensings: docs, pagination: paginationMeta({ page, limit, skip }, total) });
  } catch (error) {
    next(error);
  }
};

/** GET /api/pharmacy/dispensing/:id */
export const getDispensing = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const doc = await Dispensing.findById(req.params.id)
      .populate('dispensedBy', 'name')
      .populate({
        path: 'prescriptionId',
        select: 'prescriptionNumber status doctor patient',
        populate: [
          { path: 'doctor', select: 'user', populate: { path: 'user', select: 'name' } },
          { path: 'patient', select: 'mrn user', populate: { path: 'user', select: 'name' } },
        ],
      });
    if (!doc) throw new AppError(404, 'عملية الصرف غير موجودة', 'DISPENSING_NOT_FOUND');
    res.json({ success: true, dispensing: doc });
  } catch (error) {
    next(error);
  }
};

/** POST /api/pharmacy/dispensing/:id/cancel */
export const cancelDispensingRecord = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const result = await cancelDispensing({
      dispensingId: req.params.id,
      userId: String(req.user?.id),
      reason: req.body?.reason,
    });

    await logAudit(req, {
      action: 'dispensing.cancelled',
      resource: 'Dispensing',
      resourceId: req.params.id,
      metadata: {
        prescriptionId: String(result.dispensing.prescriptionId),
        reason: result.dispensing.cancelReason,
        restoredItems: result.dispensing.items.length,
      },
    });

    res.json({ success: true, dispensing: result.dispensing, prescription: result.prescription });
  } catch (error) {
    next(error);
  }
};
