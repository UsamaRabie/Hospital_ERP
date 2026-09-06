import { Response, NextFunction } from 'express';
import Prescription, { PrescriptionStatus } from '../models/Prescription';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';
import { AppError } from '../services/invoiceService';
import {
  createDraftPrescription,
  updateDraftPrescription,
  issuePrescription,
  createAndIssuePrescription,
  cancelPrescription as cancelPrescriptionUseCase,
  replacePrescription,
  sanitizeForPatient,
} from '../services/prescriptionService';
import { parsePagination, paginationMeta } from '../utils/pagination';

/* Thin HTTP layer — all business rules live in services/prescriptionService.ts
   and services/dispensingService.ts (see PHARMACY-ARCHITECTURE.md). */

async function resolvePatientFromUser(userId?: string) {
  if (!userId) return null;
  return Patient.findOne({ user: userId }).select('_id mrn');
}

/**
 * Legacy one-shot endpoint (POST /api/prescriptions): creates AND issues.
 * Kept backward-compatible for existing UI/scripts — new flows should use the
 * draft → issue lifecycle via POST /api/visits/:visitId/prescriptions + issue.
 */
export const createPrescription = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rx = await createAndIssuePrescription({
      userId: String(req.user?.id),
      appointmentId: req.body?.appointmentId,
      visitId: req.body?.visitId,
      patientId: req.body?.patientId,
      items: req.body?.items,
      notes: req.body?.notes,
    });

    await logAudit(req, {
      action: 'prescription.issued',
      resource: 'Prescription',
      resourceId: String(rx._id),
      metadata: {
        patientId: String(rx.patient),
        appointmentId: rx.appointment?.toString(),
        visitId: rx.visit?.toString(),
        itemsCount: rx.items.length,
        mode: 'one_shot',
      },
    });

    res.status(201).json({ success: true, prescription: rx });
  } catch (error) {
    next(error);
  }
};

/** POST /api/visits/:visitId/prescriptions — creates a DRAFT. */
export const createVisitPrescription = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const draft = await createDraftPrescription({
      userId: String(req.user?.id),
      visitId: req.params.id,
      items: req.body?.items,
      notes: req.body?.notes,
    });

    await logAudit(req, {
      action: 'prescription.created',
      resource: 'Prescription',
      resourceId: String(draft._id),
      metadata: { visitId: req.params.id, patientId: String(draft.patient), status: 'draft' },
    });

    res.status(201).json({ success: true, prescription: draft });
  } catch (error) {
    next(error);
  }
};

/** PUT /api/prescriptions/:id/draft — edit while still a draft. */
export const updatePrescriptionDraft = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rx = await updateDraftPrescription(req.params.id, String(req.user?.id), {
      items: req.body?.items,
      notes: req.body?.notes,
    });

    await logAudit(req, {
      action: 'prescription.updated',
      resource: 'Prescription',
      resourceId: String(rx._id),
      metadata: { fields: Object.keys(req.body || {}) },
    });

    res.json({ success: true, prescription: rx });
  } catch (error) {
    next(error);
  }
};

/** POST /api/prescriptions/:id/issue */
export const issuePrescriptionEndpoint = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rx = await issuePrescription(req.params.id, String(req.user?.id));

    await logAudit(req, {
      action: 'prescription.issued',
      resource: 'Prescription',
      resourceId: String(rx._id),
      metadata: {
        patientId: String(rx.patient),
        prescriptionNumber: rx.prescriptionNumber,
        itemsCount: rx.items.length,
      },
    });

    res.json({ success: true, prescription: rx });
  } catch (error) {
    next(error);
  }
};

/** POST /api/prescriptions/:id/cancel (PUT kept as legacy alias in routes). */
export const cancelPrescription = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rx = await cancelPrescriptionUseCase(
      req.params.id,
      { userId: String(req.user?.id), role: String(req.user?.role || '') },
      req.body?.reason
    );

    await logAudit(req, {
      action: 'prescription.cancelled',
      resource: 'Prescription',
      resourceId: String(rx._id),
      metadata: { reason: rx.cancelReason },
    });

    res.json({ success: true, prescription: rx });
  } catch (error) {
    next(error);
  }
};

/** POST /api/prescriptions/:id/replace — withdraw original, issue corrected copy. */
export const replacePrescriptionEndpoint = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const replacement = await replacePrescription(req.params.id, {
      userId: String(req.user?.id),
      items: req.body?.items,
      notes: req.body?.notes,
      replacementReason: req.body?.replacementReason,
    });

    await logAudit(req, {
      action: 'prescription.replaced',
      resource: 'Prescription',
      resourceId: String(replacement._id),
      metadata: {
        replacedPrescriptionId: req.params.id,
        reason: replacement.replacementReason,
        prescriptionNumber: replacement.prescriptionNumber,
      },
    });

    res.status(201).json({ success: true, prescription: replacement });
  } catch (error) {
    next(error);
  }
};

/** GET /api/prescriptions/my — patient's own prescriptions (sanitized, paginated). */
export const getMyPrescriptions = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const patient = await resolvePatientFromUser(req.user?.id);
    if (!patient) throw new AppError(404, 'المريض غير موجود', 'PATIENT_NOT_FOUND');

    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const query = { patient: patient._id };

    const [docs, total] = await Promise.all([
      Prescription.find(query)
        .populate({ path: 'doctor', select: 'user', populate: { path: 'user', select: 'name avatar' } })
        .populate('appointment', 'date startTime')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Prescription.countDocuments(query),
    ]);

    const sanitized = docs.map((d) => sanitizeForPatient(d as any));
    res.json({ success: true, prescriptions: sanitized, pagination: paginationMeta({ page, limit, skip }, total) });
  } catch (error) {
    next(error);
  }
};

/** GET /api/prescriptions?patientId=&status= — staff list scoped by role. */
const VALID_STATUSES: PrescriptionStatus[] = [
  'draft',
  'issued',
  'partially_dispensed',
  'dispensed',
  'cancelled',
];

export const listPrescriptions = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const query: Record<string, unknown> = {};

    /* Doctors are always scoped to their own prescriptions */
    if (req.user?.role === 'doctor') {
      const doctor = await Doctor.findOne({ user: req.user.id }).select('_id');
      if (!doctor) throw new AppError(403, 'غير مصرح', 'NOT_PRESCRIBER');
      query.doctor = doctor._id;
    }

    if (req.query.patientId) query.patient = req.query.patientId;
    const statusParam = String(req.query.status || '');
    if (VALID_STATUSES.includes(statusParam as PrescriptionStatus)) query.status = statusParam;

    const [docs, total] = await Promise.all([
      Prescription.find(query)
        .populate({ path: 'patient', select: 'mrn user', populate: { path: 'user', select: 'name phone' } })
        .populate({ path: 'doctor', select: 'user specialty', populate: { path: 'user', select: 'name' } })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Prescription.countDocuments(query),
    ]);

    res.json({ success: true, prescriptions: docs, pagination: paginationMeta({ page, limit, skip }, total) });
  } catch (error) {
    next(error);
  }
};

/** GET /api/prescriptions/:id — prescriber / owning patient / pharmacy / admin. */
export const getPrescriptionById = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rx = await Prescription.findById(req.params.id)
      .populate({
        path: 'doctor',
        select: 'user specialty',
        populate: { path: 'user', select: 'name' },
      })
      .populate('appointment', 'date startTime');

    if (!rx) throw new AppError(404, 'الوصفة غير موجودة', 'PRESCRIPTION_NOT_FOUND');

    const role = String(req.user?.role || '');
    const isAdmin = ['hospital_admin', 'super_admin'].includes(role);
    const isPharmacy = ['pharmacist', 'receptionist'].includes(role);

    let isOwnerPatient = false;
    let isPrescriber = false;

    if (role === 'patient') {
      const patient = await Patient.findOne({ user: req.user?.id }).select('_id');
      isOwnerPatient = Boolean(patient && String(patient._id) === String(rx.patient));
      if (!isOwnerPatient) throw new AppError(403, 'غير مصرح', 'FORBIDDEN');
    } else {
      const doctorDoc: any = await Doctor.findById(rx.doctor).select('user');
      isPrescriber = Boolean(
        doctorDoc && req.user?.id && String(doctorDoc.user) === String(req.user?.id)
      );
      if (!isPrescriber && !isAdmin && !isPharmacy) {
        throw new AppError(403, 'غير مصرح', 'FORBIDDEN');
      }
    }

    if (isOwnerPatient) {
      return void res.json({ success: true, prescription: sanitizeForPatient(rx) });
    }
    res.json({ success: true, prescription: rx });
  } catch (error) {
    next(error);
  }
};

/** GET /api/prescriptions/doctor — legacy doctor-scoped listing. */
export const getPrescriptionsForDoctor = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id }).select('_id');
    if (!doctor) throw new AppError(403, 'غير مصرح', 'NOT_PRESCRIBER');

    const query: Record<string, unknown> = { doctor: doctor._id };
    if (req.query.patientId) query.patient = req.query.patientId;
    if (req.query.status && VALID_STATUSES.includes(String(req.query.status) as PrescriptionStatus)) {
      query.status = req.query.status;
    }

    const prescriptions = await Prescription.find(query)
      .populate({ path: 'patient', select: 'mrn user', populate: { path: 'user', select: 'name phone' } })
      .sort({ createdAt: -1 })
      .limit(100);

    res.json({ success: true, prescriptions });
  } catch (error) {
    next(error);
  }
};
