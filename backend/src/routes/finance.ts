import { Router } from 'express';
import { body, param } from 'express-validator';
import {
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  getFinanceReport,
} from '../controllers/financeController';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { PERMISSIONS } from '../constants/permissions';

const router = Router();

router.use(protect);

/* Reports */
router.get('/report', requirePermission(PERMISSIONS.FINANCE_VIEW), getFinanceReport);

/* Expenses */
const expenseValidators = [
  body('title').optional({ values: 'undefined' }).isString().trim().isLength({ min: 2, max: 200 }).withMessage('عنوان المصروف مطلوب'),
  body('amount').optional({ values: 'undefined' }).isFloat({ min: 0.01, max: 10000000 }).withMessage('قيمة المصروف غير صالحة'),
  body('category')
    .optional({ values: 'undefined' })
    .isIn(['salaries', 'rent', 'utilities', 'supplies', 'equipment', 'maintenance', 'marketing', 'insurance', 'other'])
    .withMessage('تصنيف المصروف غير صالح'),
  body('expenseDate').optional({ values: 'falsy' }).isISO8601().withMessage('تاريخ غير صالح'),
  body('vendor').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('referenceNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
];
/* POST requires the core fields */
const createExpenseValidators = [
  body('title').isString().trim().isLength({ min: 2, max: 200 }).withMessage('عنوان المصروف مطلوب'),
  body('amount').isFloat({ min: 0.01, max: 10000000 }).withMessage('قيمة المصروف غير صالحة'),
  ...expenseValidators.slice(2),
];

router.get('/expenses', requirePermission(PERMISSIONS.EXPENSES_VIEW), getExpenses);
router.post(
  '/expenses',
  requirePermission(PERMISSIONS.EXPENSES_CREATE),
  validate(createExpenseValidators),
  createExpense
);
router.put(
  '/expenses/:id',
  requirePermission(PERMISSIONS.EXPENSES_MANAGE),
  validate([param('id').isMongoId().withMessage('معرف غير صالح'), ...expenseValidators]),
  updateExpense
);
router.delete(
  '/expenses/:id',
  requirePermission(PERMISSIONS.EXPENSES_DELETE),
  validate([param('id').isMongoId().withMessage('معرف غير صالح')]),
  deleteExpense
);

export default router;
