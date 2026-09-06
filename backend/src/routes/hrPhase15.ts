import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { PERMISSIONS } from '../constants/permissions';
import { protect, requirePermission, requireAnyPermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as c from '../controllers/hrPhase15Controller';

const router = Router();
router.use(protect);

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');

/* ==================== OVERTIME ==================== */
router.get(
  '/overtime',
  requireAnyPermission(PERMISSIONS.HR_OVERTIME_VIEW, PERMISSIONS.HR_OVERTIME_APPROVE),
  validate([
    query('employeeId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['draft', 'pending', 'approved', 'rejected', 'cancelled']),
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.listOvertimeHandler
);
router.get('/overtime/:id', requireAnyPermission(PERMISSIONS.HR_OVERTIME_VIEW, PERMISSIONS.HR_OVERTIME_APPROVE), validate([idParam]), c.getOvertimeHandler);
router.post(
  '/overtime',
  requireAnyPermission(PERMISSIONS.HR_OVERTIME_REQUEST, PERMISSIONS.HR_OVERTIME_APPROVE),
  validate([
    body('date').isISO8601().withMessage('التاريخ مطلوب'),
    body('startTime').matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('صيغة وقت البداية HH:mm'),
    body('endTime').matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('صيغة وقت النهاية HH:mm'),
    body('reason').isString().trim().isLength({ min: 5, max: 500 }).withMessage('السبب مطلوب (٥ أحرف على الأقل)'),
    body('employeeId').optional({ values: 'falsy' }).isMongoId(),
    body('branch').optional({ values: 'falsy' }).isMongoId(),
    body('shift').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.createOvertimeHandler
);
router.patch('/overtime/:id/approve', requirePermission(PERMISSIONS.HR_OVERTIME_APPROVE), validate([idParam]), c.approveOvertimeHandler);
router.patch(
  '/overtime/:id/reject',
  requirePermission(PERMISSIONS.HR_OVERTIME_APPROVE),
  validate([idParam, body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الرفض مطلوب')]),
  c.rejectOvertimeHandler
);
router.patch(
  '/overtime/:id/cancel',
  requireAnyPermission(PERMISSIONS.HR_OVERTIME_REQUEST, PERMISSIONS.HR_OVERTIME_APPROVE),
  validate([idParam, body('cancellationReason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  c.cancelOvertimeHandler
);

/* ==================== ADVANCES / LOANS ==================== */
router.get(
  '/advances',
  requireAnyPermission(PERMISSIONS.HR_ADVANCES_VIEW, PERMISSIONS.HR_ADVANCES_APPROVE),
  validate([
    query('employeeId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['draft', 'pending', 'approved', 'rejected', 'cancelled']),
  ]),
  c.listAdvancesHandler
);
router.post(
  '/advances',
  requireAnyPermission(PERMISSIONS.HR_ADVANCES_REQUEST, PERMISSIONS.HR_ADVANCES_APPROVE),
  validate([
    body('amount').isFloat({ min: 1 }).withMessage('مبلغ السلفة مطلوب'),
    body('installments').isInt({ min: 1, max: 24 }).withMessage('عدد الأقساط بين 1 و 24'),
    body('reason').isString().trim().isLength({ min: 5, max: 500 }).withMessage('السبب مطلوب (٥ أحرف على الأقل)'),
    body('employeeId').optional({ values: 'falsy' }).isMongoId(),
    body('branch').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.createAdvanceHandler
);
router.patch('/advances/:id/approve', requirePermission(PERMISSIONS.HR_ADVANCES_APPROVE), validate([idParam]), c.approveAdvanceHandler);
router.patch(
  '/advances/:id/reject',
  requirePermission(PERMISSIONS.HR_ADVANCES_APPROVE),
  validate([idParam, body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الرفض مطلوب')]),
  c.rejectAdvanceHandler
);
router.patch(
  '/advances/:id/cancel',
  requireAnyPermission(PERMISSIONS.HR_ADVANCES_REQUEST, PERMISSIONS.HR_ADVANCES_APPROVE),
  validate([idParam, body('cancellationReason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  c.cancelAdvanceHandler
);

/* ==================== PAYROLL SETTINGS ==================== */
router.get('/payroll-settings', requirePermission(PERMISSIONS.HR_PAYROLL_SETTINGS_VIEW), c.getPayrollSettingsHandler);
router.put(
  '/payroll-settings',
  requirePermission(PERMISSIONS.HR_PAYROLL_SETTINGS_MANAGE),
  validate([
    body('expectedWorkingDays').optional({ values: 'falsy' }).isInt({ min: 1, max: 31 }),
    body('absenceDeductionEnabled').optional().isBoolean(),
    body('unpaidLeaveDeductionEnabled').optional().isBoolean(),
    body('lateDeductionPerOccurrence').optional({ values: 'falsy' }).isFloat({ min: 0 }),
    body('overtimeRate').optional({ values: 'falsy' }).isFloat({ min: 0.5, max: 5 }),
    body('overtimeEnabled').optional().isBoolean(),
    body('advanceRecoveryEnabled').optional().isBoolean(),
    body('currency').optional({ values: 'falsy' }).isString().trim().isLength({ max: 8 }),
  ]),
  c.updatePayrollSettingsHandler
);

/* ==================== PAYROLL ADJUSTMENTS ==================== */
router.get(
  '/adjustments',
  requirePermission(PERMISSIONS.HR_PAYROLL_ADJUST),
  validate([
    query('periodId').optional({ values: 'falsy' }).isMongoId(),
    query('recordId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['applied', 'reverted']),
  ]),
  c.listAdjustmentsHandler
);
router.post(
  '/adjustments',
  requirePermission(PERMISSIONS.HR_PAYROLL_ADJUST),
  validate([
    body('payrollRecord').isMongoId().withMessage('سجل الرواتب مطلوب'),
    body('type').isIn(['bonus', 'deduction', 'correction']).withMessage('نوع التسوية غير صحيح'),
    body('amount').isFloat().withMessage('المبلغ مطلوب'),
    body('label').isString().trim().isLength({ min: 2, max: 120 }).withMessage('الوصف مطلوب'),
    body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('السبب مطلوب'),
  ]),
  c.createAdjustmentHandler
);
router.patch(
  '/adjustments/:id/revert',
  requirePermission(PERMISSIONS.HR_PAYROLL_ADJUST),
  validate([idParam, body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('السبب مطلوب')]),
  c.revertAdjustmentHandler
);

/* ==================== CONTRACT AMEND / RENEW ==================== */
router.patch(
  '/contracts/:id/amend',
  requirePermission(PERMISSIONS.HR_CONTRACTS_AMEND),
  validate([
    idParam,
    body('type').isIn(['renewal', 'adjustment', 'promotion', 'transfer']).withMessage('نوع التعديل غير صحيح'),
    body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('newEndDate').optional({ values: 'falsy' }).isISO8601(),
    body('newBaseSalary').optional({ values: 'falsy' }).isFloat({ min: 0 }),
    body('newWorkingHoursPerWeek').optional({ values: 'falsy' }).isInt({ min: 1, max: 60 }),
    body('newProbationEndDate').optional({ values: 'falsy' }).isISO8601(),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  ]),
  c.amendContractHandler
);
router.post(
  '/contracts/:id/renew',
  requirePermission(PERMISSIONS.HR_CONTRACTS_AMEND),
  validate([
    idParam,
    body('newEndDate').isISO8601().withMessage('تاريخ النهاية الجديد مطلوب'),
    body('newBaseSalary').optional({ values: 'falsy' }).isFloat({ min: 0 }),
    body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  ]),
  c.renewContractHandler
);

/* ==================== HR ANALYTICS ==================== */
router.get(
  '/analytics/dashboard',
  requirePermission(PERMISSIONS.HR_ANALYTICS_VIEW),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
    query('branch').optional({ values: 'falsy' }).isMongoId(),
    query('department').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.hrDashboardHandler
);
router.get(
  '/analytics/workforce',
  requirePermission(PERMISSIONS.HR_ANALYTICS_VIEW),
  validate([
    query('branch').optional({ values: 'falsy' }).isMongoId(),
    query('department').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.workforceSummaryHandler
);
router.get(
  '/analytics/attendance',
  requirePermission(PERMISSIONS.HR_ANALYTICS_VIEW),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.attendanceAnalyticsHandler
);
router.get(
  '/analytics/payroll',
  requirePermission(PERMISSIONS.HR_ANALYTICS_VIEW),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
    query('status').optional({ values: 'falsy' }).isIn(['calculated', 'approved', 'paid', 'posted', 'closed']),
  ]),
  c.payrollAnalyticsHandler
);

export default router;
