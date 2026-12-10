import { Router } from 'express';
import { body, param } from 'express-validator';
import {
  createVisit,
  updateVisit,
  getVisitsForPatient,
  getMyVisits,
  getMyDoctorVisits,
  getConsultationQueue,
  getVisitById,
  getBillingContextByAppointment,
  addVisitService,
  removeVisitService,
  completeVisit,
  generateVisitInvoice,
} from '../controllers/visitController';
import { createVisitPrescription } from '../controllers/prescriptionController';
import { protect, requirePermission, requireAnyPermission, requireDoctorProfile } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';

const router = Router();

router.use(protect);

router.get('/my', requirePermission(PERMISSIONS.PORTAL_RECORDS), getMyVisits); // patient's own visits
/* A doctor's own visits — same screen as /my, but scoped to the caller */
router.get(
  '/mine',
  /* A doctor holds queue.view and medical_records.*, not visits.view */
  requireAnyPermission(PERMISSIONS.VISITS_VIEW, PERMISSIONS.QUEUE_VIEW, PERMISSIONS.MEDICAL_RECORDS_VIEW),
  requireDoctorProfile(),
  getMyDoctorVisits
);
router.get('/queue', requirePermission(PERMISSIONS.QUEUE_VIEW), requireDoctorProfile(), getConsultationQueue);
router.get(
  '/patient/:patientId',
  requireAnyPermission(PERMISSIONS.MEDICAL_RECORDS_CREATE),
  requireDoctorProfile(),
  getVisitsForPatient
);
router.get(
  '/by-appointment/:appointmentId',
  requireAnyPermission(PERMISSIONS.VISITS_VIEW, PERMISSIONS.INVOICES_VIEW, PERMISSIONS.MEDICAL_RECORDS_CREATE),
  validate([param('appointmentId').isMongoId()]),
  getBillingContextByAppointment
);

/* Clinical lifecycle (doctors) */
router.post(
  '/',
  requirePermission(PERMISSIONS.MEDICAL_RECORDS_CREATE),
  requireDoctorProfile(),
  validate([
    body('patientId').optional().isMongoId(),
    body('appointmentId').optional({ values: 'falsy' }).isMongoId(),
    body('status').not().exists().withMessage('حالة الزيارة يديرها النظام فقط'),
  ]),
  createVisit
);
router.put(
  '/:id',
  requirePermission(PERMISSIONS.MEDICAL_RECORDS_UPDATE),
  requireDoctorProfile(),
  validate([
    param('id').isMongoId(),
    body('status').not().exists().withMessage('استخدم نقطة نهاية الإكمال لتغيير الحالة'),
    body('performedServices').not().exists().withMessage('أضف الخدمات عبر نقطة نهاية الخدمات'),
  ]),
  updateVisit
);
router.get(
  '/:id',
  requireAnyPermission(PERMISSIONS.VISITS_VIEW, PERMISSIONS.MEDICAL_RECORDS_VIEW),
  validate([param('id').isMongoId()]),
  getVisitById
);
router.post(
  '/:id/services',
  requirePermission(PERMISSIONS.MEDICAL_RECORDS_UPDATE),
  validate([
    param('id').isMongoId(),
    body('serviceId').isMongoId().withMessage('معرف خدمة غير صالح'),
    body('quantity').optional().isInt({ min: 1, max: 20 }).withMessage('الكمية بين 1 و 20'),
  ]),
  addVisitService
);
router.delete(
  '/:id/services/:itemId',
  requirePermission(PERMISSIONS.MEDICAL_RECORDS_UPDATE),
  validate([param('id').isMongoId(), param('itemId').isMongoId()]),
  removeVisitService
);
router.post(
  '/:id/complete',
  requirePermission(PERMISSIONS.MEDICAL_RECORDS_UPDATE),
  requireDoctorProfile(),
  validate([param('id').isMongoId()]),
  completeVisit
);

/* Draft prescription scoped to this encounter (doctor-owned) */
router.post(
  '/:id/prescriptions',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_CREATE),
  validate([
    param('id').isMongoId(),
    body('items').isArray({ min: 1, max: 20 }).withMessage('يجب إضافة دواء واحد على الأقل'),
    body('items.*.medicationId').optional({ values: 'falsy' }).isMongoId(),
    body('items.*.medication').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
    body('items.*.dosage').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
    body('items.*.frequency').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
    body('items.*.duration').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
    body('items.*.instructions').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('items.*.quantity').optional().isInt({ min: 1, max: 1000 }),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 2000 }),
  ]),
  createVisitPrescription
);

/* Billing bridge — reception/accountant/admin; doctors lack INVOICES_CREATE */
router.post(
  '/:id/invoice',
  requirePermission(PERMISSIONS.INVOICES_CREATE),
  validate([param('id').isMongoId()]),
  generateVisitInvoice
);

export default router;
