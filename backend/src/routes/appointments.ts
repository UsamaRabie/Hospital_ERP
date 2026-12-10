import {
  Router } from 'express';
import { body } from 'express-validator';
import {
  bookAppointment,
  transitionAppointment,
  getPatientAppointments,
  cancelAppointment,
  addTreatment,
  getQueueInfo,
  createReceptionAppointment,
  rescheduleAppointment,
  getAllAppointments,
  getAvailability,
  getRangeAvailabilityEndpoint,
  getConsultationPriceHandler,
} from '../controllers/appointmentController';
import {
  protect,
  requirePermission,
  requireAnyPermission,
  requireAppointmentTransition,
  requireDoctorProfile,
  authorize,
} from '../middleware/auth';
import { rateLimiters } from '../middleware/rateLimiter';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';

const router = Router();

/* Public availability — browsing requires no authentication */
router.get('/availability', rateLimiters.publicRead, getAvailability);
router.get('/range-availability', rateLimiters.publicRead, getRangeAvailabilityEndpoint);
router.get('/consultation-price', rateLimiters.publicRead, getConsultationPriceHandler);

/* Patient booking */
const bookingRules = [
  body('doctorId').isMongoId().withMessage('معرّف الطبيب غير صالح'),
  body('date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('صيغة التاريخ غير صالحة'),
  body('startTime').matches(/^\d{2}:\d{2}$/).withMessage('صيغة الوقت غير صالحة'),
  body('reason').optional().trim().isLength({ max: 500 }).withMessage('سبب الزيارة طويل جداً'),
];

router.post('/', rateLimiters.booking, protect, requirePermission(PERMISSIONS.PORTAL_APPOINTMENTS), validate(bookingRules), bookAppointment);
router.get('/my-appointments', protect, requirePermission(PERMISSIONS.PORTAL_APPOINTMENTS), getPatientAppointments);

/* Reception / staff listing */
router.get('/all', protect, requirePermission(PERMISSIONS.APPOINTMENTS_VIEW), getAllAppointments);
router.post('/reception', rateLimiters.booking, protect, requirePermission(PERMISSIONS.APPOINTMENTS_CREATE), validate(bookingRules), createReceptionAppointment);

/* Queue info */
/* Staff with appointments.view, or a patient reading their own queue position
   (the handler exposes only the caller's own position to patients) */
router.get(
  '/queue/:doctorId',
  protect,
  requireAnyPermission(PERMISSIONS.APPOINTMENTS_VIEW, PERMISSIONS.PORTAL_APPOINTMENTS),
  getQueueInfo
);

/* State machine transitions: approve/reject/cancel/checkin/noshow/start/complete */
router.put('/:id/status', protect, requireAppointmentTransition(), transitionAppointment);
router.put(
  '/:id/reschedule',
  protect,
  requireAnyPermission(PERMISSIONS.APPOINTMENTS_RESCHEDULE, PERMISSIONS.PORTAL_APPOINTMENTS),
  rescheduleAppointment
);

/* Patient self-cancellation */
router.put('/:id/cancel', protect, requirePermission(PERMISSIONS.PORTAL_APPOINTMENTS), cancelAppointment);

/* NOTE: money is collected ONLY through the invoice domain
   (POST /invoices/:id/payments). There is no appointment-level
   payment endpoint — reception works from the invoice screen. */

/* Legacy treatment notes (doctor) */
router.put('/:id/treatment', protect, authorize('doctor'), requireDoctorProfile(), addTreatment);

export default router;
