import { Router, Request, Response } from 'express';
import { body, param } from 'express-validator';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import * as treasuryService from '../services/treasuryService';

import { auditMutations } from '../middleware/auditTrail';

const router = Router();
router.use(auditMutations);
router.use(protect);

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');

/* ═══════════════════════════════════════════════════════════════
   CASH DRAWERS
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/drawers',
  requirePermission(PERMISSIONS.TREASURY_MANAGE_DRAWERS),
  validate([
    body('drawerNumber').isString().trim().notEmpty().withMessage('رقم الخزنة مطلوب'),
    body('drawerName').isString().trim().notEmpty().withMessage('اسم الخزنة مطلوب'),
  ]),
  async (req: Request, res: Response) => {
    const drawer = await treasuryService.createDrawer({
      ...req.body,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: drawer });
  }
);

router.get(
  '/drawers',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  async (req: Request, res: Response) => {
    const result = await treasuryService.listDrawers({
      branch: req.query.branch as string,
      status: req.query.status as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json(result);
  }
);

router.get(
  '/drawers/:id',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const drawer = await treasuryService.getDrawer(req.params.id);
    res.json({ data: drawer });
  }
);

router.put(
  '/drawers/:id',
  requirePermission(PERMISSIONS.TREASURY_MANAGE_DRAWERS),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const drawer = await treasuryService.updateDrawer(req.params.id, req.body);
    res.json({ data: drawer });
  }
);

/* ═══════════════════════════════════════════════════════════════
   CASHIER SESSIONS
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/sessions/open',
  requirePermission(PERMISSIONS.TREASURY_OPEN_SESSION),
  validate([
    body('drawerId').isMongoId().withMessage('معرف الخزنة غير صالح'),
    body('openingBalance').isFloat({ min: 0 }).withMessage('الرصيد الافتتاحي غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const session = await treasuryService.openSession({
      drawerId: req.body.drawerId,
      cashierId: (req as any).user.id,
      branch: req.body.branch,
      openingBalance: req.body.openingBalance,
      notes: req.body.notes,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: session });
  }
);

router.put(
  '/sessions/:id/close',
  requirePermission(PERMISSIONS.TREASURY_CLOSE_SESSION),
  validate([
    idParam,
    body('actualClosingBalance').isFloat({ min: 0 }).withMessage('الرصيد الختامي الفعلي غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const session = await treasuryService.closeSession({
      sessionId: req.params.id,
      actualClosingBalance: req.body.actualClosingBalance,
      closingUserId: (req as any).user.id,
      notes: req.body.notes,
    });
    res.json({ data: session });
  }
);

router.put(
  '/sessions/:id/reconcile',
  requirePermission(PERMISSIONS.TREASURY_RECONCILE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const session = await treasuryService.reconcileSession({
      sessionId: req.params.id,
      reconciledBy: (req as any).user.id,
      notes: req.body.notes,
    });
    res.json({ data: session });
  }
);

router.get(
  '/sessions',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  async (req: Request, res: Response) => {
    const result = await treasuryService.listSessions({
      drawerId: req.query.drawerId as string,
      cashierId: req.query.cashierId as string,
      status: req.query.status as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json(result);
  }
);

router.get(
  '/sessions/:id',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const session = await treasuryService.getSession(req.params.id);
    res.json({ data: session });
  }
);

/* ═══════════════════════════════════════════════════════════════
   CASH MOVEMENTS
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/movements',
  requirePermission(PERMISSIONS.TREASURY_RECORD_MOVEMENT),
  validate([
    body('movementType').isIn(['collection', 'petty_cash', 'deposit', 'transfer_in', 'transfer_out', 'reversal', 'adjustment', 'expense_payment']).withMessage('نوع الحركة غير صالح'),
    body('drawerId').isMongoId().withMessage('معرف الخزنة غير صالح'),
    body('sessionId').isMongoId().withMessage('معرف الجلسة غير صالح'),
    body('amount').isFloat({ min: 0.01 }).withMessage('المبلغ غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const movement = await treasuryService.recordMovement({
      ...req.body,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: movement });
  }
);

router.post(
  '/movements/:id/reverse',
  requirePermission(PERMISSIONS.TREASURY_RECORD_MOVEMENT),
  validate([idParam, body('reason').isString().trim().notEmpty().withMessage('سبب الاسترداد مطلوب')]),
  async (req: Request, res: Response) => {
    const movement = await treasuryService.reverseMovement({
      movementId: req.params.id,
      reason: req.body.reason,
      reversedBy: (req as any).user.id,
    });
    res.json({ data: movement });
  }
);

router.get(
  '/movements',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  async (req: Request, res: Response) => {
    const result = await treasuryService.listMovements({
      drawerId: req.query.drawerId as string,
      sessionId: req.query.sessionId as string,
      movementType: req.query.movementType as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 50,
    });
    res.json(result);
  }
);

router.get(
  '/movements/:id',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const movement = await treasuryService.getMovement(req.params.id);
    res.json({ data: movement });
  }
);

/* ═══════════════════════════════════════════════════════════════
   CASH DEPOSITS
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/deposits',
  requirePermission(PERMISSIONS.TREASURY_CREATE_DEPOSIT),
  validate([
    body('drawerId').isMongoId().withMessage('معرف الخزنة غير صالح'),
    body('treasuryAccountId').isMongoId().withMessage('معرف الحساب الخزني غير صالح'),
    body('amount').isFloat({ min: 0.01 }).withMessage('المبلغ غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const deposit = await treasuryService.createDeposit({
      ...req.body,
      depositedBy: (req as any).user.id,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: deposit });
  }
);

router.put(
  '/deposits/:id/confirm',
  requirePermission(PERMISSIONS.TREASURY_CONFIRM_DEPOSIT),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const deposit = await treasuryService.confirmDeposit({
      depositId: req.params.id,
      confirmedBy: (req as any).user.id,
    });
    res.json({ data: deposit });
  }
);

router.put(
  '/deposits/:id/reject',
  requirePermission(PERMISSIONS.TREASURY_CONFIRM_DEPOSIT),
  validate([idParam, body('reason').isString().trim().notEmpty().withMessage('سبب الرفض مطلوب')]),
  async (req: Request, res: Response) => {
    const deposit = await treasuryService.rejectDeposit({
      depositId: req.params.id,
      rejectedBy: (req as any).user.id,
      reason: req.body.reason,
    });
    res.json({ data: deposit });
  }
);

router.get(
  '/deposits',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  async (req: Request, res: Response) => {
    const result = await treasuryService.listDeposits({
      drawerId: req.query.drawerId as string,
      treasuryAccountId: req.query.treasuryAccountId as string,
      status: req.query.status as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json(result);
  }
);

router.get(
  '/deposits/:id',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const deposit = await treasuryService.getDeposit(req.params.id);
    res.json({ data: deposit });
  }
);

/* ═══════════════════════════════════════════════════════════════
   TREASURY ACCOUNTS
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/accounts',
  requirePermission(PERMISSIONS.TREASURY_MANAGE_ACCOUNTS),
  validate([
    body('accountNumber').isString().trim().notEmpty().withMessage('رقم الحساب مطلوب'),
    body('accountName').isString().trim().notEmpty().withMessage('اسم الحساب مطلوب'),
    body('type').isIn(['bank', 'cash_vault', 'investment', 'other']).withMessage('نوع الحساب غير صالح'),
    body('glAccountId').isMongoId().withMessage('معرف حساب الأستاذ غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const account = await treasuryService.createTreasuryAccount({
      ...req.body,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: account });
  }
);

router.get(
  '/accounts',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  async (req: Request, res: Response) => {
    const accounts = await treasuryService.listTreasuryAccounts({
      type: req.query.type as string,
      branch: req.query.branch as string,
      isActive: req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined,
    });
    res.json({ data: accounts });
  }
);

router.get(
  '/accounts/:id',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const account = await treasuryService.getTreasuryAccount(req.params.id);
    res.json({ data: account });
  }
);

router.put(
  '/accounts/:id',
  requirePermission(PERMISSIONS.TREASURY_MANAGE_ACCOUNTS),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const account = await treasuryService.updateTreasuryAccount(req.params.id, req.body);
    res.json({ data: account });
  }
);

/* ═══════════════════════════════════════════════════════════════
   TREASURY TRANSFERS
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/transfers',
  requirePermission(PERMISSIONS.TREASURY_CREATE_TRANSFER),
  validate([
    body('fromAccountId').isMongoId().withMessage('معرف الحساب المرسل غير صالح'),
    body('toAccountId').isMongoId().withMessage('معرف الحساب المستقبل غير صالح'),
    body('amount').isFloat({ min: 0.01 }).withMessage('المبلغ غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const transfer = await treasuryService.createTransfer({
      ...req.body,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: transfer });
  }
);

router.put(
  '/transfers/:id/approve',
  requirePermission(PERMISSIONS.TREASURY_APPROVE_TRANSFER),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const transfer = await treasuryService.approveTransfer({
      transferId: req.params.id,
      approvedBy: (req as any).user.id,
    });
    res.json({ data: transfer });
  }
);

router.put(
  '/transfers/:id/complete',
  requirePermission(PERMISSIONS.TREASURY_COMPLETE_TRANSFER),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const transfer = await treasuryService.completeTransfer({
      transferId: req.params.id,
      completedBy: (req as any).user.id,
      bankReference: req.body.bankReference,
    });
    res.json({ data: transfer });
  }
);

router.put(
  '/transfers/:id/cancel',
  requirePermission(PERMISSIONS.TREASURY_CREATE_TRANSFER),
  validate([idParam, body('reason').isString().trim().notEmpty().withMessage('سبب الإلغاء مطلوب')]),
  async (req: Request, res: Response) => {
    const transfer = await treasuryService.cancelTransfer({
      transferId: req.params.id,
      cancelledBy: (req as any).user.id,
      reason: req.body.reason,
    });
    res.json({ data: transfer });
  }
);

router.put(
  '/transfers/:id/reject',
  requirePermission(PERMISSIONS.TREASURY_APPROVE_TRANSFER),
  validate([idParam, body('reason').isString().trim().notEmpty().withMessage('سبب الرفض مطلوب')]),
  async (req: Request, res: Response) => {
    const transfer = await treasuryService.rejectTransfer({
      transferId: req.params.id,
      rejectedBy: (req as any).user.id,
      reason: req.body.reason,
    });
    res.json({ data: transfer });
  }
);

router.get(
  '/transfers',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  async (req: Request, res: Response) => {
    const result = await treasuryService.listTransfers({
      fromAccountId: req.query.fromAccountId as string,
      toAccountId: req.query.toAccountId as string,
      status: req.query.status as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json(result);
  }
);

router.get(
  '/transfers/:id',
  requirePermission(PERMISSIONS.TREASURY_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const transfer = await treasuryService.getTransfer(req.params.id);
    res.json({ data: transfer });
  }
);

/* ═══════════════════════════════════════════════════════════════
   DAILY FINANCIAL CLOSE
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/daily-close',
  requirePermission(PERMISSIONS.TREASURY_DAILY_CLOSE),
  validate([
    body('closeDate').isISO8601().withMessage('تاريخ الإغلاق غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const close = await treasuryService.createDailyClose({
      closeDate: new Date(req.body.closeDate),
      branch: req.body.branch,
      createdBy: (req as any).user.id,
    });
    res.status(201).json({ data: close });
  }
);

router.put(
  '/daily-close/:id/close',
  requirePermission(PERMISSIONS.TREASURY_DAILY_CLOSE),
  validate([
    idParam,
    body('actualCash').isFloat({ min: 0 }).withMessage('المبلغ النقدي الفعلي غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const close = await treasuryService.closeDay({
      closeId: req.params.id,
      actualCash: req.body.actualCash,
      closedBy: (req as any).user.id,
      notes: req.body.notes,
    });
    res.json({ data: close });
  }
);

router.put(
  '/daily-close/:id/review',
  requirePermission(PERMISSIONS.TREASURY_DAILY_CLOSE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const close = await treasuryService.reviewDailyClose({
      closeId: req.params.id,
      reviewedBy: (req as any).user.id,
      notes: req.body.notes,
    });
    res.json({ data: close });
  }
);

router.get(
  '/daily-close',
  requirePermission(PERMISSIONS.TREASURY_VIEW_REPORTS),
  async (req: Request, res: Response) => {
    const result = await treasuryService.listDailyCloses({
      branch: req.query.branch as string,
      status: req.query.status as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json(result);
  }
);

router.get(
  '/daily-close/:id',
  requirePermission(PERMISSIONS.TREASURY_VIEW_REPORTS),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const close = await treasuryService.getDailyClose(req.params.id);
    res.json({ data: close });
  }
);

/* ═══════════════════════════════════════════════════════════════
   TREASURY DASHBOARD
   ═══════════════════════════════════════════════════════════════ */

router.get(
  '/dashboard',
  requirePermission(PERMISSIONS.TREASURY_VIEW_REPORTS),
  async (req: Request, res: Response) => {
    const dashboard = await treasuryService.getTreasuryDashboard({
      branch: req.query.branch as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
    });
    res.json({ data: dashboard });
  }
);

export default router;
