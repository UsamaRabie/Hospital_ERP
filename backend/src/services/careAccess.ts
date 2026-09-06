import Appointment from '../models/Appointment';
import Patient from '../models/Patient';

/**
 * Care-relationship gate for doctor→patient clinical actions outside an
 * encounter: allowed when they share an appointment or an explicitly
 * shared medical record / lab result.
 */
export async function assertDoctorPatientAccess(doctorId: string, patientId: string): Promise<void> {
  const hasAppointment = await Appointment.exists({ doctor: doctorId, patient: patientId });
  if (hasAppointment) return;
  const shared = await Patient.exists({
    _id: patientId,
    $or: [
      { 'medicalHistory.sharedWith': doctorId },
      { 'labResults.sharedWith': doctorId },
      { 'familyMembers.medicalHistory.sharedWith': doctorId },
      { 'familyMembers.labResults.sharedWith': doctorId },
    ],
  });
  if (!shared) {
    const err: any = new Error('لا تملك صلاحية الوصول لهذا المريض');
    err.statusCode = 403;
    throw err;
  }
}
