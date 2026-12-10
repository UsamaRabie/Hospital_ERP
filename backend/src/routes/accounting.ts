import { Router, Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';
import * as accountingService from '../services/accountingService';

const router = Router();
router.use(protect);

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');

const accountValidation = [
  body('code').isString().trim().notEmpty().withMessage('رمز الحساب مطلوب'),
  body('name').isString().trim().notEmpty().withMessage('اسم الحساب مطلوب'),
  body('nameAr').isString().trim().notEmpty().withMessage('اسم الحساب بالعربية مطلوب'),
  body('type').isIn(['asset', 'liability', 'equity', 'revenue', 'expense']).withMessage('نوع الحساب غير صالح'),
  body('normalBalance').isIn(['debit', 'credit']).withMessage('الرصيد الطبيعي غير صالح'),
];

/* ═══════════════════════════════════════════════════════════════
   ACCOUNTS
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/',
  requirePermission(PERMISSIONS.ACCOUNTING_MANAGE_ACCOUNTS),
  validate(accountValidation),
  async (req: Request, res: Response) => {
    const account = await accountingService.createAccount({
      code: req.body.code,
      name: req.body.name,
      nameAr: req.body.nameAr,
      type: req.body.type,
      parentId: req.body.parentId,
      normalBalance: req.body.normalBalance,
      isSystemAccount: req.body.isSystemAccount,
      description: req.body.description,
    });
    res.status(201).json({ data: account });
  }
);

router.get(
  '/',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  async (req: Request, res: Response) => {
    const result = await accountingService.listAccounts({
      type: req.query.type as any,
      isActive: req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined,
      search: req.query.search as string,
      parentId: req.query.parentId as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 100,
    });
    res.json(result);
  }
);

router.get(
  '/hierarchy',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  async (_req: Request, res: Response) => {
    const accounts = await accountingService.getAccountHierarchy();
    res.json({ data: accounts });
  }
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.ACCOUNTING_MANAGE_ACCOUNTS),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const account = await accountingService.updateAccount(req.params.id, req.body);
    res.json({ data: account });
  }
);

router.patch(
  '/:id/toggle-active',
  requirePermission(PERMISSIONS.ACCOUNTING_MANAGE_ACCOUNTS),
  validate([idParam, body('isActive').isBoolean().withMessage('حالة التفعيل مطلوبة')]),
  async (req: Request, res: Response) => {
    const account = await accountingService.toggleAccountActive(req.params.id, req.body.isActive);
    res.json({ data: account });
  }
);

/* ═══════════════════════════════════════════════════════════════
   JOURNALS
   ═══════════════════════════════════════════════════════════════ */

router.post(
  '/journals',
  requirePermission(PERMISSIONS.ACCOUNTING_CREATE_JOURNAL),
  validate([
    body('description').isString().trim().notEmpty().withMessage('وصف القيد مطلوب'),
    body('lines').isArray({ min: 2 }).withMessage('القيد يجب أن يحتوي على سطرين على الأقل'),
    body('lines.*.accountId').isMongoId().withMessage('معرف الحساب غير صالح'),
    body('lines.*.debit').optional().isFloat({ min: 0 }),
    body('lines.*.credit').optional().isFloat({ min: 0 }),
  ]),
  async (req: Request, res: Response) => {
    const journal = await accountingService.createJournal({
      entryDate: req.body.entryDate ? new Date(req.body.entryDate) : undefined,
      description: req.body.description,
      sourceType: req.body.sourceType,
      sourceId: req.body.sourceId,
      eventType: req.body.eventType,
      lines: req.body.lines,
      idempotencyKey: req.body.idempotencyKey,
    });
    res.status(201).json({ data: journal });
  }
);

router.get(
  '/journals',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  async (req: Request, res: Response) => {
    const result = await accountingService.listJournals({
      status: req.query.status as any,
      sourceType: req.query.sourceType as any,
      dateFrom: req.query.dateFrom as string,
      dateTo: req.query.dateTo as string,
      account: req.query.account as string,
      search: req.query.search as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    res.json(result);
  }
);

router.get(
  '/journals/:id',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const journal = await accountingService.getJournal(req.params.id);
    res.json({ data: journal });
  }
);

router.post(
  '/journals/:id/lines',
  requirePermission(PERMISSIONS.ACCOUNTING_CREATE_JOURNAL),
  validate([
    idParam,
    body('accountId').isMongoId().withMessage('معرف الحساب غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const journal = await accountingService.addJournalLine(req.params.id, {
      accountId: req.body.accountId,
      debit: req.body.debit,
      credit: req.body.credit,
      description: req.body.description,
      reference: req.body.reference,
    });
    res.json({ data: journal });
  }
);

router.post(
  '/journals/:id/validate',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await accountingService.validateJournal(req.params.id);
    res.json({ data: result });
  }
);

router.post(
  '/journals/:id/post',
  requirePermission(PERMISSIONS.ACCOUNTING_POST_JOURNAL),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const journal = await accountingService.postJournal(req.params.id, (req as any).user._id);
    res.json({ data: journal });
  }
);

router.post(
  '/journals/:id/reverse',
  requirePermission(PERMISSIONS.ACCOUNTING_REVERSE_JOURNAL),
  validate([
    idParam,
    body('reason').isString().trim().notEmpty().withMessage('سبب الإلغاء مطلوب'),
  ]),
  async (req: Request, res: Response) => {
    const reversal = await accountingService.reverseJournal(req.params.id, req.body.reason, (req as any).user._id);
    res.json({ data: reversal });
  }
);

/* ═══════════════════════════════════════════════════════════════
   PERIODS
   ═══════════════════════════════════════════════════════════════ */

router.get(
  '/periods',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  async (req: Request, res: Response) => {
    const periods = await accountingService.listPeriods({
      status: req.query.status as string,
      year: Number(req.query.year),
    });
    res.json({ data: periods });
  }
);

router.post(
  '/periods',
  requirePermission(PERMISSIONS.ACCOUNTING_CLOSE_PERIOD),
  validate([
    body('year').isInt({ min: 2020, max: 2100 }).withMessage('السنة غير صالحة'),
    body('month').isInt({ min: 1, max: 12 }).withMessage('الشهر غير صالح'),
  ]),
  async (req: Request, res: Response) => {
    const period = await accountingService.createPeriod(req.body.year, req.body.month);
    res.status(201).json({ data: period });
  }
);

router.post(
  '/periods/:id/close',
  requirePermission(PERMISSIONS.ACCOUNTING_CLOSE_PERIOD),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const period = await accountingService.closePeriod(req.params.id, (req as any).user._id);
    res.json({ data: period });
  }
);

/* ═══════════════════════════════════════════════════════════════
   REPORTS
   ═══════════════════════════════════════════════════════════════ */

router.get(
  '/reports/trial-balance',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW_TRIAL_BALANCE),
  async (req: Request, res: Response) => {
    const result = await accountingService.getTrialBalance({
      dateFrom: req.query.dateFrom as string,
      dateTo: req.query.dateTo as string,
    });
    res.json({ data: result });
  }
);

router.get(
  '/reports/general-ledger',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW_GL),
  validate([query('accountId').isMongoId().withMessage('معرف الحساب مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await accountingService.getGeneralLedger({
      accountId: req.query.accountId as string,
      dateFrom: req.query.dateFrom as string,
      dateTo: req.query.dateTo as string,
      sourceType: req.query.sourceType as string,
      patientId: req.query.patientId as string,
      invoiceId: req.query.invoiceId as string,
      paymentId: req.query.paymentId as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 50,
    });
    res.json(result);
  }
);

router.get(
  '/reports/profit-loss',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW_PNL),
  async (req: Request, res: Response) => {
    const result = await accountingService.getProfitAndLoss({
      dateFrom: req.query.dateFrom as string,
      dateTo: req.query.dateTo as string,
      department: req.query.department as string,
    });
    res.json({ data: result });
  }
);

router.get(
  '/reports/balance-sheet',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW_BALANCE_SHEET),
  async (req: Request, res: Response) => {
    const result = await accountingService.getBalanceSheet({
      asOfDate: req.query.asOfDate as string,
    });
    res.json({ data: result });
  }
);

router.get(
  '/reports/accounts-receivable',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW_AR),
  async (_req: Request, res: Response) => {
    const result = await accountingService.getAccountsReceivable();
    res.json({ data: result });
  }
);

router.get(
  '/reports/accounts-payable',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW_AP),
  async (_req: Request, res: Response) => {
    const result = await accountingService.getAccountsPayable();
    res.json({ data: result });
  }
);

router.get(
  '/reports/dashboard',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  async (_req: Request, res: Response) => {
    const result = await accountingService.getDashboard();
    res.json({ data: result });
  }
);

/* ═══════════════════════════════════════════════════════════════
   ACCOUNT BALANCES
   ═══════════════════════════════════════════════════════════════ */

router.get(
  '/accounts/:id/balance',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW_GL),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await accountingService.getAccountBalance({
      accountId: req.params.id,
      dateFrom: req.query.dateFrom as string,
      dateTo: req.query.dateTo as string,
    });
    res.json({ data: result });
  }
);

/* ═══════════════════════════════════════════════════════════════
   ACCOUNT BY ID
   ═══════════════════════════════════════════════════════════════ */

// Keep this route last: a bare '/:id' also matches the static single-segment
// paths above ('/journals', '/periods'), so registering it earlier swallowed
// them and made both list endpoints answer 400 "معرف غير صالح".
router.get(
  '/:id',
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const account = await accountingService.getAccount(req.params.id);
    res.json({ data: account });
  }
);

export default router;
