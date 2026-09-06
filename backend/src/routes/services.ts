import { Router } from 'express';
import { body, query } from 'express-validator';
import { protect, requirePermission, requireAnyPermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import {
  listServices,
  getService,
  createService,
  updateService,
  setServiceStatus,
  deleteService,
  getServiceCatalog,
} from '../controllers/serviceController';

const router = Router();

router.use(protect);

/* Doctor-facing price-free catalog — MUST be declared before /:id */
router.get(
  '/catalog',
  requireAnyPermission(PERMISSIONS.MEDICAL_RECORDS_CREATE, PERMISSIONS.SERVICES_VIEW),
  validate([
    query('q').optional().isString().trim().isLength({ max: 100 }),
    query('category').optional().isIn(['consultation', 'lab', 'imaging', 'procedure', 'other']),
  ]),
  getServiceCatalog
);
router.get('/', requirePermission(PERMISSIONS.SERVICES_VIEW), listServices);
router.get('/:id', requirePermission(PERMISSIONS.SERVICES_VIEW), getService);
router.post(
  '/',
  requirePermission(PERMISSIONS.SERVICES_MANAGE),
  validate([
    body('code').matches(/^[A-Za-z0-9_-]{2,40}$/).withMessage('كود الخدمة مطلوب (حروف لاتينية/أرقام، 2-40)'),
    body('name').isString().trim().isLength({ min: 2, max: 200 }).withMessage('اسم الخدمة مطلوب'),
    body('category').optional().isIn(['consultation', 'lab', 'imaging', 'procedure', 'other']).withMessage('تصنيف غير صالح'),
    body('defaultPrice').isFloat({ min: 0 }).withMessage('السعر الافتراضي يجب أن يكون رقماً غير سالب'),
    body('currency').optional().isIn(['EGP', 'SAR', 'USD']).withMessage('عملة غير مدعومة'),
    body('department').optional({ values: 'falsy' }).isMongoId().withMessage('معرف القسم غير صالح'),
  ]),
  createService
);
router.put(
  '/:id',
  requirePermission(PERMISSIONS.SERVICES_MANAGE),
  validate([
    body('name').optional().isString().trim().isLength({ min: 2, max: 200 }),
    body('category').optional().isIn(['consultation', 'lab', 'imaging', 'procedure', 'other']),
    body('defaultPrice').optional().isFloat({ min: 0 }),
    body('currency').optional().isIn(['EGP', 'SAR', 'USD']),
    body('department').optional({ values: 'falsy' }).isMongoId(),
  ]),
  updateService
);
router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.SERVICES_MANAGE),
  validate([body('active').isBoolean().withMessage('active يجب أن يكون true/false')]),
  setServiceStatus
);
router.delete('/:id', requirePermission(PERMISSIONS.SERVICES_MANAGE), deleteService);

export default router;
