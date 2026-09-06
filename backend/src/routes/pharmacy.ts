import { Router } from 'express';
import { body, query } from 'express-validator';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import {
  getPharmacyQueue,
  dispenseFromPrescription,
  listDispensings,
  getDispensing,
  cancelDispensingRecord,
} from '../controllers/pharmacyController';

const router = Router();

router.use(protect);

/* Pharmacy queue — actionable prescriptions by default */
router.get(
  '/queue',
  requirePermission(PERMISSIONS.PHARMACY_VIEW),
  validate([
    query('status').optional().isIn(['draft', 'issued', 'partially_dispensed', 'dispensed', 'cancelled']),
    query('q').optional().isString().trim().isLength({ max: 60 }),
    query('doctorId').optional().isMongoId(),
    query('patientId').optional().isMongoId(),
    query('dateFrom').optional().isISO8601(),
    query('dateTo').optional().isISO8601(),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  getPharmacyQueue
);

/* Dispensing history */
router.get(
  '/dispensing',
  requirePermission(PERMISSIONS.PHARMACY_VIEW),
  validate([
    query('prescriptionId').optional().isMongoId(),
    query('patientId').optional().isMongoId(),
    query('status').optional().isIn(['completed', 'cancelled']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  listDispensings
);

router.get('/dispensing/:id', requirePermission(PERMISSIONS.PHARMACY_VIEW), getDispensing);

/* Dispense (atomic; idempotencyKey makes retries safe) */
router.post(
  '/prescriptions/:rxId/dispense',
  requirePermission(PERMISSIONS.PHARMACY_DISPENSE),
  validate([
    body('lines').isArray({ min: 1, max: 30 }).withMessage('يجب إضافة صنف واحد على الأقل للصرف'),
    body('lines.*.itemId').isMongoId().withMessage('معرّف الصنف غير صالح'),
    body('lines.*.quantity').isInt({ min: 1, max: 1000 }).withMessage('كمية الصرف يجب أن تكون بين 1 و 1000'),
    body('idempotencyKey').optional().isString().trim().isLength({ min: 8, max: 100 }),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
  ]),
  dispenseFromPrescription
);

/* Cancel a dispensing record — quantities restored atomically */
router.post(
  '/dispensing/:id/cancel',
  requirePermission(PERMISSIONS.PHARMACY_CANCEL_DISPENSE),
  validate([body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 })]),
  cancelDispensingRecord
);

export default router;
