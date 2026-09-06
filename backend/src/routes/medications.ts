import { Router } from 'express';
import { body, query } from 'express-validator';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import {
  listMedications,
  getMedication,
  createMedication,
  updateMedication,
  archiveMedication,
} from '../controllers/medicationController';

const router = Router();

router.use(protect);

/* Catalog search/list — read-only for prescribing + pharmacy workflows */
router.get(
  '/',
  requirePermission(PERMISSIONS.MEDICATIONS_VIEW),
  validate([
    query('q').optional().isString().trim().isLength({ max: 200 }),
    query('active').optional().isIn(['true', 'false']),
    query('dosageForm').optional().isString().trim(),
    query('route').optional().isString().trim(),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  listMedications
);

router.get('/:id', requirePermission(PERMISSIONS.MEDICATIONS_VIEW), getMedication);

router.post(
  '/',
  requirePermission(PERMISSIONS.MEDICATIONS_CREATE),
  validate([
    body('code')
      .matches(/^[A-Za-z0-9_-]{2,30}$/)
      .withMessage('رمز الدواء يجب أن يكون حروفًا وأرقامًا (2-30)'),
    body('genericName').isString().trim().isLength({ min: 2, max: 200 }).withMessage('الاسم العلمي مطلوب'),
    body('brandName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
    body('strength').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
    body('dosageForm')
      .isString()
      .withMessage('شكل الجرعة مطلوب')
      .isIn(['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'cream', 'ointment', 'gel', 'drops', 'suppository', 'inhaler', 'spray', 'patch', 'other'])
      .withMessage('شكل الجرعة غير صالح'),
    body('route')
      .isString()
      .withMessage('طريقة الإعطاء مطلوبة')
      .isIn(['oral', 'topical', 'iv', 'im', 'sc', 'rectal', 'ophthalmic', 'otic', 'nasal', 'inhalation', 'sublingual', 'other'])
      .withMessage('طريقة الإعطاء غير صالحة'),
    body('unit').optional({ values: 'falsy' }).isString().trim().isLength({ max: 50 }),
    body('description').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
    body('instructions').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('requiresPrescription').optional().isBoolean(),
    body('controlled').optional().isBoolean(),
  ]),
  createMedication
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.MEDICATIONS_UPDATE),
  validate([
    body('code').optional().matches(/^[A-Za-z0-9_-]{2,30}$/),
    body('genericName').optional().isString().trim().isLength({ min: 2, max: 200 }),
    body('brandName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
    body('strength').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
    body('dosageForm').optional().isIn(['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'cream', 'ointment', 'gel', 'drops', 'suppository', 'inhaler', 'spray', 'patch', 'other']),
    body('route').optional().isIn(['oral', 'topical', 'iv', 'im', 'sc', 'rectal', 'ophthalmic', 'otic', 'nasal', 'inhalation', 'sublingual', 'other']),
    body('unit').optional({ values: 'falsy' }).isString().trim().isLength({ max: 50 }),
    body('description').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
    body('instructions').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('requiresPrescription').optional().isBoolean(),
    body('controlled').optional().isBoolean(),
  ]),
  updateMedication
);

/** Soft archive toggle (never a hard delete — history must persist) */
router.patch('/:id/archive', requirePermission(PERMISSIONS.MEDICATIONS_ARCHIVE), archiveMedication);

export default router;
