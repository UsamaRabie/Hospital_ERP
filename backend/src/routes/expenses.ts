import { Router, Request, Response } from 'express';
import { body, param } from 'express-validator';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import * as expenseService from '../services/expenseService';

import { auditMutations } from '../middleware/auditTrail';

const router = Router();
router.use(auditMutations);
router.use(protect);

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');

const expenseValidation = [
  body('title').isString().trim().notEmpty().withMessage('عنوان المصروف مطلوب'),
  body('category').isIn(['operational', 'salary', 'procurement', 'utilities', 'maintenance', 'marketing', 'insurance', 'tax', 'other']).withMessage('فئة المصروف غير صالحة'),
  body('amount').isFloat({ min: 0.01 }).withMessage('مبلغ المصروف غير صالح'),
];

/* ═══════════════════════════════════════════════════════════════
   EXPENSE CRUD
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/',
  requirePermission(PERMISSIONS.EXPENSES_SUBMIT),
  validate(expenseValidation),
  async (req: Request, res: Response) => {
    const expense = await expenseService.createExpense({
      ...req.body,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: expense });
  }
);

router.get(
  '/',
  requirePermission(PERMISSIONS.EXPENSES_VIEW_TREASURY),
  async (req: Request, res: Response) => {
    const result = await expenseService.listExpenses({
      status: req.query.status as string,
      category: req.query.category as string,
      departmentId: req.query.departmentId as string,
      branchId: req.query.branchId as string,
      supplierId: req.query.supplierId as string,
      requestedBy: req.query.requestedBy as string,
      priority: req.query.priority as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json(result);
  }
);

router.get(
  '/dashboard',
  requirePermission(PERMISSIONS.EXPENSES_VIEW_DASHBOARD),
  async (req: Request, res: Response) => {
    const dashboard = await expenseService.getExpenseDashboard({
      branchId: req.query.branchId as string,
      departmentId: req.query.departmentId as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
    });
    res.json({ data: dashboard });
  }
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.EXPENSES_VIEW_TREASURY),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const expense = await expenseService.getExpense(req.params.id);
    res.json({ data: expense });
  }
);

/* ═══════════════════════════════════════════════════════════════
   EXPENSE WORKFLOW
   ═══════════════════════════════════════════════════════════════ */

router.put(
  '/:id/submit',
  requirePermission(PERMISSIONS.EXPENSES_SUBMIT),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const expense = await expenseService.submitExpense(req.params.id);
    res.json({ data: expense });
  }
);

router.put(
  '/:id/approve',
  requirePermission(PERMISSIONS.EXPENSES_APPROVE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const expense = await expenseService.approveExpense({
      expenseId: req.params.id,
      approvedBy: (req as any).user.id,
    });
    res.json({ data: expense });
  }
);

router.put(
  '/:id/reject',
  requirePermission(PERMISSIONS.EXPENSES_REJECT),
  validate([idParam, body('reason').isString().trim().notEmpty().withMessage('سبب الرفض مطلوب')]),
  async (req: Request, res: Response) => {
    const expense = await expenseService.rejectExpense({
      expenseId: req.params.id,
      rejectedBy: (req as any).user.id,
      reason: req.body.reason,
    });
    res.json({ data: expense });
  }
);

router.put(
  '/:id/pay',
  requirePermission(PERMISSIONS.EXPENSES_PAY),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const expense = await expenseService.payExpense({
      expenseId: req.params.id,
      paidBy: (req as any).user.id,
      paymentReference: req.body.paymentReference,
      financialTransactionId: req.body.financialTransactionId,
    });
    res.json({ data: expense });
  }
);

router.put(
  '/:id/reverse',
  requirePermission(PERMISSIONS.EXPENSES_REVERSE_TREASURY),
  validate([idParam, body('reason').isString().trim().notEmpty().withMessage('سبب الاسترداد مطلوب')]),
  async (req: Request, res: Response) => {
    const expense = await expenseService.reverseExpense({
      expenseId: req.params.id,
      reversedBy: (req as any).user.id,
      reason: req.body.reason,
    });
    res.json({ data: expense });
  }
);

export default router;
