import { Router } from 'express';
import { body, param } from 'express-validator';
import { protect, requirePermission, requireAnyPermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import { listPayments, getPaymentById, getReceipt, reversePayment } from '../controllers/paymentController';
import { getMyPayments } from '../controllers/invoiceController';

const router = Router();

router.use(protect);

/* Patient self-service — MUST be declared before /:id */
router.get('/my', requirePermission(PERMISSIONS.PORTAL_BILLING), getMyPayments);

router.get('/', requirePermission(PERMISSIONS.PAYMENTS_VIEW), listPayments);
router.get(
  '/:id',
  requirePermission(PERMISSIONS.PAYMENTS_VIEW),
  validate([param('id').isMongoId().withMessage('معرف غير صالح')]),
  getPaymentById
);
/* Receipt: staff with payments.view OR the owning patient —
   fine-grained ownership is enforced inside the controller */
router.get(
  '/:id/receipt',
  /* Staff with payments.view, or the owning patient. Ownership is enforced
     inside the controller; the permission decides who may ask at all. */
  requireAnyPermission(PERMISSIONS.PAYMENTS_VIEW, PERMISSIONS.PORTAL_BILLING),
  validate([param('id').isMongoId().withMessage('معرف غير صالح')]),
  getReceipt
);

/* Controlled reversal — accounting correction only (accountant / admin) */
router.post(
  '/:id/reverse',
  requirePermission(PERMISSIONS.PAYMENTS_REVERSE),
  validate([
    param('id').isMongoId().withMessage('معرف غير صالح'),
    body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب العكس مطلوب'),
  ]),
  reversePayment
);

export default router;
