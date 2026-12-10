import { Router } from 'express';
import { body, param } from 'express-validator';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import {
  createInvoiceHandler,
  updateInvoiceHandler,
  listInvoices,
  getInvoiceById,
  issueInvoiceHandler,
  cancelInvoiceHandler,
  deleteInvoiceHandler,
  createPaymentForInvoice,
  getMyInvoices,
} from '../controllers/invoiceController';

const router = Router();

router.use(protect);

/* Patient self-service — MUST be declared before /:id */
router.get('/my', requirePermission(PERMISSIONS.PORTAL_BILLING), getMyInvoices);

const itemRules = [
  body('items').isArray({ min: 1, max: 100 }).withMessage('بنود الفاتورة مطلوبة'),
  body('items.*.serviceId').isMongoId().withMessage('معرف خدمة غير صالح'),
  body('items.*.quantity').isInt({ min: 1, max: 1000 }).withMessage('الكمية بين 1 و 1000'),
  body('items.*.discount').optional().isFloat({ min: 0 }),
  body('items.*.tax').optional().isFloat({ min: 0 }),
];

router.get('/', requirePermission(PERMISSIONS.INVOICES_VIEW), listInvoices);
router.post(
  '/',
  requirePermission(PERMISSIONS.INVOICES_CREATE),
  validate([
    body('patientId').isMongoId().withMessage('معرف المريض غير صالح'),
    ...itemRules,
    body('invoiceDiscount').optional().isFloat({ min: 0 }),
    body('appointmentId').optional({ values: 'falsy' }).isMongoId(),
    body('visitId').optional({ values: 'falsy' }).isMongoId(),
    body('notes').optional().isString().isLength({ max: 2000 }),
  ]),
  createInvoiceHandler
);
router.put(
  '/:id',
  requirePermission(PERMISSIONS.INVOICES_CREATE),
  validate([param('id').isMongoId(), ...itemRules.map((r) => r.optional())]),
  updateInvoiceHandler
);
router.get('/:id', requirePermission(PERMISSIONS.INVOICES_VIEW), getInvoiceById);

router.post(
  '/:id/issue',
  requirePermission(PERMISSIONS.INVOICES_ISSUE),
  validate([param('id').isMongoId()]),
  issueInvoiceHandler
);
router.post(
  '/:id/cancel',
  requirePermission(PERMISSIONS.INVOICES_CANCEL),
  validate([
    param('id').isMongoId(),
    body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الإلغاء مطلوب'),
  ]),
  cancelInvoiceHandler
);
router.delete('/:id', requirePermission(PERMISSIONS.INVOICES_CREATE), deleteInvoiceHandler);

/* Record money received against this invoice (internal cashier/collection flow) */
router.post(
  '/:id/payments',
  requirePermission(PERMISSIONS.PAYMENTS_RECORD),
  validate([
    param('id').isMongoId(),
    body('amount').isFloat({ gt: 0, max: 10_000_000 }).withMessage('قيمة التحصيل يجب أن تكون أكبر من صفر'),
    body('method').isIn(['cash', 'card', 'bank_transfer', 'other']).withMessage('طريقة تحصيل غير مدعومة'),
    body('referenceNumber').optional().isString().isLength({ max: 100 }),
    body('notes').optional().isString().isLength({ max: 500 }),
    /* Retry-safety key: bounded, sane characters only */
    body('idempotencyKey')
      .optional({ values: 'falsy' })
      .isString()
      .matches(/^[\w@:.+-]{8,100}$/)
      .withMessage('مفتاح تكرار غير صالح'),
  ]),
  createPaymentForInvoice
);

export default router;
