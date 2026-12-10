import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { PERMISSIONS } from '../constants/permissions';
import { requirePermission, requireAnyPermission, protect } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  acceptOrderHandler,
  amendResultHandler,
  cancelOrderHandler,
  collectSpecimenHandler,
  createOrderHandler,
  finalizeResultHandler,
  getOrderHandler,
  invoiceOrderHandler,
  listOrdersHandler,
  myResultDetailHandler,
  myResultsHandler,
  patientDiagnosticsHandler,
  performOrderHandler,
  reviewResultHandler,
  startOrderHandler,
  submitResultHandler,
} from '../controllers/diagnosticController';

const router = Router();
router.use(protect);

const domainRule = body('domain').isIn(['lab', 'radiology']).withMessage('النطاق يجب أن يكون lab أو radiology');
const itemsRule = body('items')
  .isArray({ min: 1, max: 20 })
  .withMessage('العناصر مطلوبة (حتى عشرين عنصراً)')
  .custom((v: unknown[]) => v.every((i) => i && typeof i === 'object' && typeof (i as { serviceId?: unknown }).serviceId === 'string'))
  .withMessage('صيغة العناصر غير صحيحة');

router.post(
  '/',
  requirePermission(PERMISSIONS.DIAGNOSTICS_CREATE),
  validate([
    domainRule,
    body('patientId').isMongoId().withMessage('معرف المريض غير صالح'),
    body('doctorId').optional({ values: 'falsy' }).isMongoId().withMessage('معرف الطبيب غير صالح'),
    body('visitId').optional({ values: 'falsy' }).isMongoId().withMessage('معرف الزيارة غير صالح'),
    body('appointmentId').optional({ values: 'falsy' }).isMongoId().withMessage('معرف الموعد غير صالح'),
    body('priority').optional({ values: 'falsy' }).isIn(['routine', 'urgent', 'stat']).withMessage('أولوية غير معروفة'),
    body('clinicalIndication').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
    itemsRule,
  ]),
  createOrderHandler
);

/* Department queues — every operational list is paginated + clamped */
router.get(
  '/',
  requirePermission(PERMISSIONS.DIAGNOSTICS_VIEW),
  validate([
    query('domain').optional({ values: 'falsy' }).isIn(['lab', 'radiology']),
    query('status').optional({ values: 'falsy' }).isIn(['ordered', 'accepted', 'in_progress', 'completed', 'cancelled']),
    query('priority').optional({ values: 'falsy' }).isIn(['routine', 'urgent', 'stat']),
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
    query('doctorId').optional({ values: 'falsy' }).isMongoId(),
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }),
  ]),
  listOrdersHandler
);

const orderId = param('id').isMongoId().withMessage('معرف غير صالح');

router.post(
  '/:id/accept',
  requirePermission(PERMISSIONS.DIAGNOSTICS_ACCEPT),
  validate([orderId]),
  acceptOrderHandler
);

router.post(
  '/:id/specimen',
  requirePermission(PERMISSIONS.DIAGNOSTICS_PERFORM),
  validate([
    orderId,
    body('type').isString().trim().isLength({ min: 1, max: 80 }).withMessage('نوع العينة مطلوب'),
    body('accessionNumber')
      .optional({ values: 'falsy' })
      .isString().trim().matches(/^[A-Za-z0-9-]{4,40}$/).withMessage('رقم العينة غير صالح'),
    body('collectedAt').optional({ values: 'falsy' }).isISO8601(),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  ]),
  collectSpecimenHandler
);

router.post('/:id/start', requirePermission(PERMISSIONS.DIAGNOSTICS_PERFORM), validate([orderId]), startOrderHandler);
router.post('/:id/perform', requirePermission(PERMISSIONS.DIAGNOSTICS_PERFORM), validate([orderId]), performOrderHandler);

router.post(
  '/:id/result',
  requirePermission(PERMISSIONS.DIAGNOSTICS_RESULT),
  validate([
    orderId,
    body('values').optional({ values: 'null' }).isArray({ max: 60 }),
    body('values.*.name').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
    body('values.*.valueNumeric').optional({ values: 'null' }).isNumeric(),
    body('findings').optional({ values: 'falsy' }).isString().trim().isLength({ max: 8000 }),
    body('impression').optional({ values: 'falsy' }).isString().trim().isLength({ max: 4000 }),
    body('reportText').optional({ values: 'falsy' }).isString().trim().isLength({ max: 8000 }),
  ]),
  submitResultHandler
);

router.post(
  '/:id/result/finalize',
  requirePermission(PERMISSIONS.DIAGNOSTICS_RESULT),
  validate([orderId]),
  finalizeResultHandler
);

router.put(
  '/:id/result/amend',
  requirePermission(PERMISSIONS.DIAGNOSTICS_AMEND),
  validate([
    orderId,
    body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب التعديل مطلوب (٣ أحرف على الأقل)'),
    body('values').optional({ values: 'null' }).isArray({ max: 60 }),
    body('findings').optional({ values: 'falsy' }).isString().trim().isLength({ max: 8000 }),
    body('impression').optional({ values: 'falsy' }).isString().trim().isLength({ max: 4000 }),
    body('reportText').optional({ values: 'falsy' }).isString().trim().isLength({ max: 8000 }),
  ]),
  amendResultHandler
);

router.post(
  '/:id/review',
  requirePermission(PERMISSIONS.DIAGNOSTICS_REVIEW),
  validate([
    orderId,
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 4000 }),
  ]),
  reviewResultHandler
);

router.post(
  '/:id/cancel',
  requireAnyPermission(PERMISSIONS.DIAGNOSTICS_CANCEL, PERMISSIONS.DIAGNOSTICS_CREATE),
  validate([
    orderId,
    body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الإلغاء مطلوب'),
  ]),
  cancelOrderHandler
);

/* Billing stays on the INVOICE permission — clinical actors cannot reach it */
router.post(
  '/:id/invoice',
  requirePermission(PERMISSIONS.INVOICES_CREATE),
  validate([orderId]),
  invoiceOrderHandler
);

/* -------- Patient self-service -------- */
router.get('/my/results', requirePermission(PERMISSIONS.PORTAL_RESULTS), myResultsHandler);
router.get(
  '/my/results/:id',
  requirePermission(PERMISSIONS.PORTAL_RESULTS),
  validate([param('id').isMongoId().withMessage('معرف غير صالح')]),
  myResultDetailHandler
);

/* -------- Medical-record timeline (bounded references) -------- */
router.get(
  '/for-patient/:patientId',
  requireAnyPermission(PERMISSIONS.MEDICAL_RECORDS_VIEW, PERMISSIONS.VISITS_VIEW),
  validate([param('patientId').isMongoId().withMessage('معرف غير صالح')]),
  patientDiagnosticsHandler
);

/* Staff order detail — clinical content scrubbed per role inside the service.
   Registered LAST so literal prefixes above always win. */
router.get('/:id', requirePermission(PERMISSIONS.DIAGNOSTICS_VIEW), validate([orderId]), getOrderHandler);

export default router;
