import { Router, Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import * as supplierSettlementService from '../services/supplierSettlementService';

const router = Router();
router.use(protect);

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');

const settlementValidation = [
  body('supplierId').isMongoId().withMessage('معرف المورد غير صالح'),
  body('amount').isFloat({ min: 0.01 }).withMessage('المبلغ غير صالح'),
  body('paymentMethod').isIn(['cash', 'card', 'bank_transfer', 'other']).withMessage('طريقة الدفع غير صالحة'),
];

/* ═══════════════════════════════════════════════════════════════
   SETTLEMENT CRUD
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/',
  requirePermission(PERMISSIONS.SETTLEMENTS_CREATE),
  validate(settlementValidation),
  async (req: Request, res: Response) => {
    const settlement = await supplierSettlementService.createSettlement({
      ...req.body,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: settlement });
  }
);

router.get(
  '/',
  requirePermission(PERMISSIONS.SETTLEMENTS_VIEW),
  async (req: Request, res: Response) => {
    const result = await supplierSettlementService.listSettlements({
      supplierId: req.query.supplierId as string,
      status: req.query.status as string,
      paymentMethod: req.query.paymentMethod as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json(result);
  }
);

router.get(
  '/ageing',
  requirePermission(PERMISSIONS.SETTLEMENTS_VIEW_AGING),
  async (req: Request, res: Response) => {
    const ageing = await supplierSettlementService.getPayableAgeing({
      supplierId: req.query.supplierId as string,
      branchId: req.query.branchId as string,
    });
    res.json({ data: ageing });
  }
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.SETTLEMENTS_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const settlement = await supplierSettlementService.getSettlement(req.params.id);
    res.json({ data: settlement });
  }
);

/* ═══════════════════════════════════════════════════════════════
   SETTLEMENT WORKFLOW
   ═══════════════════════════════════════════════════════════════ */

router.put(
  '/:id/submit',
  requirePermission(PERMISSIONS.SETTLEMENTS_CREATE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const settlement = await supplierSettlementService.submitSettlement(req.params.id, (req as any).user.id);
    res.json({ data: settlement });
  }
);

router.put(
  '/:id/approve',
  requirePermission(PERMISSIONS.SETTLEMENTS_APPROVE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const settlement = await supplierSettlementService.approveSettlement({
      settlementId: req.params.id,
      approvedBy: (req as any).user.id,
    });
    res.json({ data: settlement });
  }
);

router.put(
  '/:id/pay',
  requirePermission(PERMISSIONS.SETTLEMENTS_PAY),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const settlement = await supplierSettlementService.paySettlement({
      settlementId: req.params.id,
      paidBy: (req as any).user.id,
      financialTransactionId: req.body.financialTransactionId,
    });
    res.json({ data: settlement });
  }
);

router.put(
  '/:id/cancel',
  requirePermission(PERMISSIONS.SETTLEMENTS_CANCEL),
  validate([idParam, body('reason').isString().trim().notEmpty().withMessage('سبب الإلغاء مطلوب')]),
  async (req: Request, res: Response) => {
    const settlement = await supplierSettlementService.cancelSettlement({
      settlementId: req.params.id,
      cancelledBy: (req as any).user.id,
      reason: req.body.reason,
    });
    res.json({ data: settlement });
  }
);

router.put(
  '/:id/reverse',
  requirePermission(PERMISSIONS.SETTLEMENTS_REVERSE),
  validate([idParam, body('reason').isString().trim().notEmpty().withMessage('سبب الاسترداد مطلوب')]),
  async (req: Request, res: Response) => {
    const settlement = await supplierSettlementService.reverseSettlement({
      settlementId: req.params.id,
      reversedBy: (req as any).user.id,
      reason: req.body.reason,
    });
    res.json({ data: settlement });
  }
);

export default router;
