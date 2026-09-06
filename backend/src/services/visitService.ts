/* Clinical encounter use-cases — all state transitions and performed-service
   rules live here; controllers stay thin. Identity is ALWAYS derived from the
   authenticated session, never from client payloads. */
import mongoose from 'mongoose';
import Visit, {
  IVisitDocument,
  MAX_PERFORMED_SERVICES,
  MAX_SERVICE_QUANTITY,
} from '../models/Visit';
import Service from '../models/Service';
import Appointment from '../models/Appointment';
import Doctor from '../models/Doctor';
import FinancialTransaction from '../models/FinancialTransaction';

export class VisitError extends Error {
  statusCode: number;
  code?: string;
  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function resolveDoctorFromUser(userId: string): Promise<{ doctorId: string; doctorName: string }> {
  const doctor = await Doctor.findOne({ user: userId }).populate<{ user: { name?: string } }>('user', 'name');
  if (!doctor) throw new VisitError(403, 'غير مصرح');
  return { doctorId: String(doctor._id), doctorName: doctor.user?.name || '' };
}

export async function getOwnedVisitOrThrow(visitId: string, doctorId: string): Promise<IVisitDocument> {
  if (!mongoose.isValidObjectId(visitId)) throw new VisitError(400, 'معرف زيارة غير صالح');
  const visit = await Visit.findById(visitId);
  if (!visit) throw new VisitError(404, 'الزيارة غير موجودة');
  if (String(visit.doctor) !== doctorId) throw new VisitError(403, 'هذه الزيارة ليست لك');
  return visit;
}

export function assertVisitEditable(visit: IVisitDocument): void {
  if (visit.status === 'completed') {
    /* Completed clinical history is immutable this phase.
       A controlled amendment workflow is documented as future scope. */
    throw new VisitError(409, 'الزيارة مكتملة ولا يمكن تعديلها — سجل زيارة متابعة جديدة', 'VISIT_COMPLETED_IMMUTABLE');
  }
  if (visit.status === 'cancelled') {
    throw new VisitError(409, 'الزيارة ملغاة', 'VISIT_CANCELLED_IMMUTABLE');
  }
}

/**
 * Adds a performed clinical service to an in-progress visit.
 * Same service added twice MERGES quantity (intent = "Consultation ×3",
 * not three duplicate lines). Price is never accepted nor stored.
 */
export async function addPerformedService(
  visitId: string,
  userId: string,
  input: { serviceId: string; quantity?: number }
): Promise<IVisitDocument> {
  const { doctorId, doctorName } = await resolveDoctorFromUser(userId);
  const visit = await getOwnedVisitOrThrow(visitId, doctorId);
  assertVisitEditable(visit);

  if (!mongoose.isValidObjectId(input.serviceId)) throw new VisitError(400, 'معرف خدمة غير صالح');
  const quantity = Math.floor(Number(input.quantity ?? 1));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_SERVICE_QUANTITY) {
    throw new VisitError(400, `الكمية يجب أن تكون بين 1 و ${MAX_SERVICE_QUANTITY}`);
  }

  const service = await Service.findById(input.serviceId).select('code name active');
  if (!service) throw new VisitError(404, 'الخدمة غير موجودة في الكتالوج');
  if (!service.active) {
    throw new VisitError(409, 'لا يمكن إضافة خدمة موقوفة لزيارة جديدة', 'SERVICE_INACTIVE');
  }

  if (visit.performedServices.length >= MAX_PERFORMED_SERVICES && !visit.performedServices.some((p) => String(p.service) === input.serviceId)) {
    throw new VisitError(409, `لا يمكن تجاوز ${MAX_PERFORMED_SERVICES} خدمة في الزيارة الواحدة`);
  }

  const existing = visit.performedServices.find((p) => String(p.service) === input.serviceId);
  if (existing) {
    existing.quantity = Math.min(existing.quantity + quantity, MAX_SERVICE_QUANTITY);
    existing.performedAt = new Date();
  } else {
    visit.performedServices.push({
      service: new mongoose.Types.ObjectId(input.serviceId),
      serviceCode: service.code,
      serviceName: service.name,
      quantity,
      performedBy: new mongoose.Types.ObjectId(doctorId),
      performedByName: doctorName,
      performedAt: new Date(),
    });
  }
  await visit.save();
  return visit;
}

export async function removePerformedService(visitId: string, userId: string, itemId: string): Promise<IVisitDocument> {
  const { doctorId } = await resolveDoctorFromUser(userId);
  const visit = await getOwnedVisitOrThrow(visitId, doctorId);
  assertVisitEditable(visit);
  if (!mongoose.isValidObjectId(itemId)) throw new VisitError(400, 'معرف بند غير صالح');

  const before = visit.performedServices.length;
  visit.performedServices = visit.performedServices.filter((p) => String(p._id) !== itemId);
  if (visit.performedServices.length === before) throw new VisitError(404, 'البند غير موجود');
  await visit.save();
  return visit;
}

/**
 * Completes the clinical encounter.
 * Minimum documentation gate: diagnosis OR clinical notes must exist.
 * Performed services are NOT mandatory — administrative/free follow-ups are
 * a legitimate encounter type in this product.
 */
export async function completeVisit(visitId: string, userId: string): Promise<IVisitDocument> {
  const { doctorId } = await resolveDoctorFromUser(userId);
  const visit = await getOwnedVisitOrThrow(visitId, doctorId);

  if (visit.status === 'completed') {
    throw new VisitError(409, 'الزيارة مكتملة مسبقاً', 'VISIT_ALREADY_COMPLETED');
  }
  assertVisitEditable(visit);

  const hasDocumentation = Boolean(
    (visit.diagnosis && visit.diagnosis.trim().length >= 2) ||
      (visit.clinicalNotes && visit.clinicalNotes.trim().length >= 2)
  );
  if (!hasDocumentation) {
    throw new VisitError(409, 'لا يمكن إكمال الزيارة قبل توثيق التشخيص أو الملاحظات الإكلينيكية');
  }

  visit.status = 'completed';
  visit.completedAt = new Date();
  visit.completedBy = new mongoose.Types.ObjectId(userId);
  await visit.save();

  /* Completing the visit finalizes its appointment through the same
     financial semantics as the state machine (revenue accrual entry). */
  if (visit.appointment) {
    const appointment = await Appointment.findById(visit.appointment);
    if (appointment && appointment.status === 'in_consultation') {
      appointment.status = 'completed';
      appointment.completedAt = new Date();
      await appointment.save();
      await postCompletionRevenue(appointment);
    }
  }
  return visit;
}

/* Shared with appointmentController's COMPLETED transition — one revenue
   semantic, idempotent via unique sparse {appointment} index. */
export async function postCompletionRevenue(appointment: { _id: mongoose.Types.ObjectId; amount?: number; doctor?: mongoose.Types.ObjectId; department?: mongoose.Types.ObjectId; specialty?: mongoose.Types.ObjectId; branch?: mongoose.Types.ObjectId }): Promise<void> {
  await FinancialTransaction.findOneAndUpdate(
    { appointment: appointment._id },
    {
      type: 'revenue',
      amount: appointment.amount || 0,
      source: 'appointment',
      appointment: appointment._id,
      doctor: appointment.doctor,
      department: appointment.department,
      specialty: appointment.specialty,
      branch: appointment.branch,
      transactionDate: new Date(),
    },
    { upsert: true }
  );
}
