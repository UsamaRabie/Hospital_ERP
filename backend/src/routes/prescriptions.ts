import { Router } from 'express';
import { body, query } from 'express-validator';
import { protect, requirePermission, requireAnyPermission, requireDoctorProfile } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import {
  createPrescription,
  updatePrescriptionDraft,
  issuePrescriptionEndpoint,
  getMyPrescriptions,
  getPrescriptionsForDoctor,
  listPrescriptions,
  getPrescriptionById,
  cancelPrescription,
  replacePrescriptionEndpoint,
} from '../controllers/prescriptionController';

const router = Router();

router.use(protect);

const itemLineValidators = [
  body('items').isArray({ min: 1, max: 20 }).withMessage('يجب إضافة دواء واحد على الأقل'),
  body('items.*.medicationId').optional({ values: 'falsy' }).isMongoId().withMessage('معرّف الدواء غير صالح'),
  body('items.*.medication')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 300 })
    .withMessage('اسم الدواء يجب ألا يتجاوز 300 حرف'),
  body('items.*.dosage').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('items.*.frequency').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('items.*.duration').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('items.*.instructions').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  body('items.*.quantity').optional().isInt({ min: 1, max: 1000 }).withMessage('الكمية يجب أن تكون بين 1 و 1000'),
];

/* Patient's own prescriptions — MUST be declared before /:id */
router.get(
  '/my',
  requirePermission(PERMISSIONS.PORTAL_PRESCRIPTIONS),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  getMyPrescriptions
);

/* Staff listings */
router.get(
  '/',
  requireAnyPermission(PERMISSIONS.PRESCRIPTIONS_VIEW, PERMISSIONS.PHARMACY_VIEW),
  listPrescriptions
);
router.get(
  '/doctor',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_CREATE),
  requireDoctorProfile(),
  getPrescriptionsForDoctor
);

/* Draft lifecycle (Phase 6) */
router.post(
  '/',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_CREATE),
  validate([
    ...itemLineValidators,
    body('appointmentId').optional({ values: 'falsy' }).isMongoId(),
    body('visitId').optional({ values: 'falsy' }).isMongoId(),
    body('patientId').optional({ values: 'falsy' }).isMongoId(),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 2000 }),
  ]),
  createPrescription /* legacy one-shot: create + issue */
);

router.put(
  '/:id/draft',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_CREATE),
  validate([
    ...itemLineValidators,
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 2000 }),
  ]),
  updatePrescriptionDraft
);

router.post(
  '/:id/issue',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_CREATE),
  requireDoctorProfile(),
  issuePrescriptionEndpoint
);

/* Withdrawal: prescriber or hospital admin (ownership checked in the service) */
router.post(
  '/:id/cancel',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_CANCEL),
  validate([body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 })]),
  cancelPrescription
);

/* Replace a wrong prescription with an issued corrected copy */
router.post(
  '/:id/replace',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_CREATE),
  validate([
    ...itemLineValidators,
    body('replacementReason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الاستبدال مطلوب'),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 2000 }),
  ]),
  replacePrescriptionEndpoint
);

router.get(
  '/:id',
  requireAnyPermission(
    PERMISSIONS.PRESCRIPTIONS_VIEW,
    PERMISSIONS.PRESCRIPTIONS_CREATE,
    PERMISSIONS.PORTAL_PRESCRIPTIONS
  ),
  getPrescriptionById
);

export default router;
