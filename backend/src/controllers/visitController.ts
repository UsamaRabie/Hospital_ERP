import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Visit from '../models/Visit';
import Appointment from '../models/Appointment';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';
import {
  addPerformedService,
  removePerformedService,
  completeVisit as completeVisitUseCase,
  assertVisitEditable,
} from '../services/visitService';
import { createInvoiceFromVisit } from '../services/invoiceService';
import { assertDoctorPatientAccess } from '../services/careAccess';

/**
 * Doctors may open a patient's record only when a care relationship exists:
 * an appointment (any status) between them, or explicit sharing.
 * Canonical implementation lives in services/careAccess.ts.
 */
export { assertDoctorPatientAccess } from '../services/careAccess';

export const createVisit = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(403).json({ message: 'غير مصرح' });
      return;
    }

    const {
      appointmentId,
      patientId,
      chiefComplaint,
      symptoms,
      diagnosis,
      clinicalNotes,
      treatmentPlan,
      followUpDate,
      followUpInstructions,
      vitals,
    } = req.body;

    if (!patientId && !appointmentId) {
      res.status(400).json({ message: 'المريض أو الموعد مطلوب' });
      return;
    }

    let finalPatientId = patientId;
    let appointment = null;
    if (appointmentId) {
      appointment = await Appointment.findById(appointmentId);
      if (!appointment) {
        res.status(404).json({ message: 'الموعد غير موجود' });
        return;
      }
      if (String(appointment.doctor) !== String(doctor._id)) {
        res.status(403).json({ message: 'هذا الموعد ليس لك' });
        return;
      }
      if (!['checked_in', 'in_consultation'].includes(appointment.status)) {
        res.status(400).json({ message: 'يجب تسجيل دخول المريض قبل بدء الكشف' });
        return;
      }
      finalPatientId = String(appointment.patient);
    } else {
      await assertDoctorPatientAccess(String(doctor._id), String(finalPatientId));
    }

    const visit = await Visit.create({
      patient: finalPatientId,
      doctor: doctor._id,
      appointment: appointment?._id,
      chiefComplaint,
      symptoms: Array.isArray(symptoms) ? symptoms : symptoms ? [symptoms] : [],
      diagnosis,
      clinicalNotes,
      treatmentPlan,
      followUpDate,
      followUpInstructions,
      vitals,
      createdBy: req.user?.id,
    });

    if (appointment) {
      // Move into consultation via state machine semantics
      if (appointment.status === 'checked_in') {
        appointment.status = 'in_consultation';
        appointment.consultationStartTime = new Date();
      }
      appointment.visit = visit._id as any;
      await appointment.save();
    }

    await logAudit(req, {
      action: 'visits.start',
      resource: 'Visit',
      resourceId: String(visit._id),
      metadata: { patientId: String(finalPatientId), appointmentId: appointmentId },
    });

    res.status(201).json({ success: true, visit });
  } catch (error) {
    next(error);
  }
};

export const updateVisit = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(403).json({ message: 'غير مصرح' });
      return;
    }

    const visit = await Visit.findById(req.params.id);
    if (!visit) {
      res.status(404).json({ message: 'الزيارة غير موجودة' });
      return;
    }
    if (String(visit.doctor) !== String(doctor._id)) {
      res.status(403).json({ message: 'هذه الزيارة ليست لك' });
      return;
    }
    /* Clinical locking — completed encounters are immutable (409, no silent overwrite).
       A controlled amendment workflow is documented future scope. */
    try {
      assertVisitEditable(visit);
    } catch (lockErr) {
      const err = lockErr as { statusCode?: number; code?: string; message?: string };
      res.status(err.statusCode || 409).json({ message: err.message, code: err.code });
      return;
    }

    const allowed = [
      'chiefComplaint',
      'symptoms',
      'diagnosis',
      'clinicalNotes',
      'treatmentPlan',
      'followUpDate',
      'followUpInstructions',
      'vitals',
    ];
    for (const key of allowed) {
      if (req.body[key] !== undefined) (visit as any)[key] = req.body[key];
    }
    await visit.save();

    await logAudit(req, {
      action: 'medical_records.update',
      resource: 'Visit',
      resourceId: String(visit._id),
    });

    res.json({ success: true, visit });
  } catch (error) {
    next(error);
  }
};

/* ============ PHASE 5 — CLINICAL SERVICES & LIFECYCLE ============ */

/** Billing context for one appointment — lets reception decide between
    "generate visit invoice" and "use the existing checkout invoice".
    Returns ids/status only; no clinical content crosses the boundary. */
export const getBillingContextByAppointment = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!mongoose.isValidObjectId(req.params.appointmentId)) {
      res.status(400).json({ message: 'معرف موعد غير صالح' });
      return;
    }
    const { default: InvoiceModel } = await import('../models/Invoice');
    const visit = await Visit.findOne({ appointment: req.params.appointmentId })
      .select('_id status performedServices')
      .lean();
    if (!visit) {
      res.json({ success: true, visit: null });
      return;
    }
    const activeInvoice = await InvoiceModel.findOne({
      $or: [
        { visit: (visit as { _id: mongoose.Types.ObjectId })._id },
        { appointment: req.params.appointmentId },
      ],
      status: { $ne: 'cancelled' },
    })
      .select('_id invoiceNumber total balance paymentStatus')
      .lean();

    res.json({
      success: true,
      visit: {
        _id: (visit as { _id: mongoose.Types.ObjectId })._id,
        status: (visit as { status: string }).status,
        servicesCount: ((visit as { performedServices?: unknown[] }).performedServices || []).length,
      },
      invoice: activeInvoice || null,
    });
  } catch (error) {
    next(error);
  }
};

/** Visit detail for the treating doctor OR staff with VISITS_VIEW (billing context) */
export const getVisitById = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({ message: 'معرف زيارة غير صالح' });
      return;
    }
    const visit = await Visit.findById(req.params.id)
      .populate({ path: 'patient', select: 'mrn gender dateOfBirth', populate: { path: 'user', select: 'name phone' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .populate('prescription');
    if (!visit) {
      res.status(404).json({ message: 'الزيارة غير موجودة' });
      return;
    }

    if (req.user?.role === 'doctor') {
      const doctor = await Doctor.findOne({ user: req.user.id }).select('_id');
      if (!doctor || String(visit.doctor?._id ?? visit.doctor) !== String(doctor._id)) {
        res.status(403).json({ message: 'هذه الزيارة ليست لك' });
        return;
      }
    }
    /* Non-doctors reach here only through requireAnyPermission(VISITS_VIEW|MEDICAL_RECORDS_VIEW) */

    res.json({ success: true, visit });
  } catch (error) {
    next(error);
  }
};

/** Adds a performed clinical service. Quantity merges duplicates; price never accepted. */
export const addVisitService = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { serviceId, quantity } = req.body as { serviceId?: string; quantity?: number };
    if (!serviceId) {
      res.status(400).json({ message: 'معرف الخدمة مطلوب' });
      return;
    }
    const visit = await addPerformedService(req.params.id, req.user!.id, { serviceId, quantity });
    await logAudit(req, {
      action: 'clinical.service_added',
      resource: 'Visit',
      resourceId: String(visit._id),
      metadata: { patientId: String(visit.patient), count: visit.performedServices.length },
    });
    res.status(201).json({ success: true, visit });
  } catch (error) {
    next(error);
  }
};

/** Removes a performed service line while the visit is still editable */
export const removeVisitService = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const visit = await removePerformedService(req.params.id, req.user!.id, req.params.itemId);
    await logAudit(req, {
      action: 'clinical.service_removed',
      resource: 'Visit',
      resourceId: String(visit._id),
      metadata: { patientId: String(visit.patient) },
    });
    res.json({ success: true, visit });
  } catch (error) {
    next(error);
  }
};

/** Completes the encounter; finalizes the linked appointment + revenue entry */
export const completeVisit = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const visit = await completeVisitUseCase(req.params.id, req.user!.id);
    await logAudit(req, {
      action: 'visits.complete',
      resource: 'Visit',
      resourceId: String(visit._id),
      metadata: { patientId: String(visit.patient), servicesCount: visit.performedServices.length },
    });
    res.json({ success: true, visit });
  } catch (error) {
    next(error);
  }
};

/** Billing bridge — reception/accountant/admin create the invoice from a completed visit.
    Idempotent: repeated calls return the same invoice. Doctors are blocked by RBAC
    (INVOICES_CREATE is not in doctorPermissions). Prices resolve server-side only. */
export const generateVisitInvoice = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await createInvoiceFromVisit(req.params.id, req.user!.id);
    await logAudit(req, {
      action: 'invoices.from_visit',
      resource: 'Invoice',
      resourceId: String(result.invoice._id),
      metadata: { visitId: String(req.params.id), existed: result.existed },
    });
    res.status(result.existed ? 200 : 201).json({
      success: true,
      invoice: result.invoice,
      existed: result.existed,
      warnings: result.warnings,
    });
  } catch (error) {
    next(error);
  }
};

export const getVisitsForPatient = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(403).json({ message: 'غير مصرح' });
      return;
    }

    const patientId = req.params.patientId;
    await assertDoctorPatientAccess(String(doctor._id), patientId);

    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

    const [visits, total] = await Promise.all([
      Visit.find({ patient: patientId })
        .populate('doctor', 'specialty')
        .sort({ visitDate: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Visit.countDocuments({ patient: patientId }),
    ]);

    await logAudit(req, {
      action: 'medical_records.view',
      resource: 'Patient',
      resourceId: patientId,
      metadata: { visitsCount: visits.length },
    });

    res.json({ success: true, visits, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } });
  } catch (error: any) {
    if (error.statusCode === 403) {
      res.status(403).json({ message: error.message });
      return;
    }
    next(error);
  }
};

/* The doctor's own visits.
 *
 * /visits/my answers the patient portal (it resolves the caller's Patient and
 * lists their visits), so a doctor calling it was refused with a 403 and the
 * "visits and reports" screen showed nothing. This lists the visits where the
 * caller is the doctor, which is the same screen's intent. */
export const getMyDoctorVisits = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctorId = (req as AuthRequest & { doctorId?: string }).doctorId;
    if (!doctorId) {
      res.status(403).json({ message: 'غير مصرح' });
      return;
    }
    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);

    const [visits, total] = await Promise.all([
      Visit.find({ doctor: doctorId })
        .populate({ path: 'patient', populate: { path: 'user', select: 'name phone avatar' } })
        .populate({ path: 'prescription' })
        .populate({ path: 'appointment', select: 'date startTime endTime status' })
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Visit.countDocuments({ doctor: doctorId }),
    ]);

    res.json({
      success: true,
      visits,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getMyVisits = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);

    const [visits, total] = await Promise.all([
      Visit.find({ patient: patient._id })
        .populate({ path: 'doctor', populate: { path: 'user', select: 'name avatar' } })
        .populate('prescription')
        /* Clinical content only — the performedServices subdocs carry no
           financial fields by schema design; nothing internal to strip */
        .select('-__v')
        .sort({ visitDate: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Visit.countDocuments({ patient: patient._id }),
    ]);

    res.json({
      success: true,
      visits,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

/** Doctor's consultation queue for today (checked-in patients waiting) */
export const getConsultationQueue = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(403).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const queue = await Appointment.find({
      doctor: doctor._id,
      date: { $gte: start, $lt: end },
      status: { $nin: ['cancelled', 'rejected', 'completed', 'rescheduled', 'no_show'] },
    })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name phone avatar dateOfBirth gender mrn' } })
      .select('-treatment')
      .sort({ startTime: 1 });

    /* Phase 5: expose each entry's open encounter so the UI routes doctors
       into the clinical workspace instead of guessing */
    const apptIds = queue.map((a: any) => a._id);
    const openVisits = apptIds.length
      ? await Visit.find({ appointment: { $in: apptIds }, status: 'in_progress' }).select('_id appointment').lean()
      : [];
    const visitByAppointment = new Map<string, string>();
    openVisits.forEach((v: any) => visitByAppointment.set(String(v.appointment), String(v._id)));

    res.json({
      success: true,
      queue: queue.map((a: any, i: number) => ({
        _id: a._id,
        position: i + 1,
        startTime: a.startTime,
        endTime: a.endTime,
        status: a.status,
        reason: a.reason,
        familyMemberName: a.familyMemberName,
        activeVisitId: visitByAppointment.get(String(a._id)) || null,
        patient: a.patient
          ? {
              _id: a.patient._id,
              name: a.patient.user?.name,
              phone: a.patient.user?.phone,
              avatar: a.patient.user?.avatar,
              dateOfBirth: a.patient.dateOfBirth,
              gender: a.patient.gender,
              bloodGroup: a.patient.bloodGroup,
              allergies: a.patient.allergies,
              mrn: a.patient.mrn,
            }
          : null,
      })),
    });
  } catch (error) {
    next(error);
  }
};
