import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { PERMISSIONS } from '../constants/permissions';
import { protect, requirePermission, requireAnyPermission, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as c from '../controllers/hrController';

const router = Router();
router.use(protect);

/* Staff accounts only — patients never touch the HR domain */
const STAFF_ROLES = [
  'hospital_admin',
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'accountant',
  'pharmacist',
  'lab_technician',
  'radiology_technician',
];

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');
const employeeBody = [
  body('name').optional({ values: 'falsy' }).isString().trim().isLength({ min: 2, max: 120 }),
  body('email').optional({ values: 'falsy' }).isEmail(),
  body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
  body('department').optional({ values: 'falsy' }).isMongoId(),
  body('branch').optional({ values: 'falsy' }).isMongoId(),
  body('jobPosition').optional({ values: 'falsy' }).isString().trim().isLength({ max: 60 }),
  body('joiningDate').optional({ values: 'falsy' }).isISO8601(),
];

/* ==================== EMPLOYEES ==================== */
router.get(
  '/employees',
  requirePermission(PERMISSIONS.HR_EMPLOYEES_VIEW),
  validate([
    query('status').optional({ values: 'falsy' }).isIn(['active', 'on_leave', 'suspended', 'terminated', 'inactive']),
    query('search').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
    query('department').optional({ values: 'falsy' }).isMongoId(),
    query('branch').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.listEmployeesHandler
);
router.post(
  '/employees',
  requirePermission(PERMISSIONS.HR_EMPLOYEES_CREATE),
  validate([
    body('name').isString().trim().isLength({ min: 2, max: 120 }).withMessage('الاسم مطلوب'),
    body('email').optional({ values: 'falsy' }).isEmail().withMessage('بريد غير صالح'),
    body('jobPosition').optional({ values: 'falsy' }).isString().trim().isLength({ max: 60 }),
    body('createAccount').optional().isBoolean(),
    body('accountRole').optional({ values: 'falsy' }).isIn(['receptionist', 'nurse', 'accountant']),
    body('accountPassword').optional({ values: 'falsy' }).isLength({ min: 6 }),
    ...employeeBody,
  ]),
  c.createEmployeeHandler
);
router.get('/employees/:id', requirePermission(PERMISSIONS.HR_EMPLOYEES_VIEW), validate([idParam]), c.getEmployeeDetailHandler);
router.put('/employees/:id', requirePermission(PERMISSIONS.HR_EMPLOYEES_UPDATE), validate([idParam, ...employeeBody]), c.updateEmployeeHandler);
router.patch(
  '/employees/:id/status',
  requirePermission(PERMISSIONS.HR_EMPLOYEES_STATUS),
  validate([
    idParam,
    body('status').isIn(['active', 'on_leave', 'suspended', 'terminated', 'inactive']).withMessage('حالة غير معروفة'),
    body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  ]),
  c.setEmployeeStatusHandler
);

/* ==================== POSITIONS ==================== */
router.get('/positions', requirePermission(PERMISSIONS.HR_EMPLOYEES_VIEW), c.listPositionsHandler);
router.post(
  '/positions',
  requirePermission(PERMISSIONS.HR_POSITIONS_MANAGE),
  validate([
    body('code').isString().trim().isLength({ min: 2, max: 40 }).withMessage('رمز المسمى مطلوب'),
    body('name').isString().trim().isLength({ min: 2, max: 80 }).withMessage('اسم المسمى مطلوب'),
    body('description').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('department').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.createPositionHandler
);
router.put('/positions/:id', requirePermission(PERMISSIONS.HR_POSITIONS_MANAGE), validate([idParam]), c.updatePositionHandler);
router.patch(
  '/positions/:id/status',
  requirePermission(PERMISSIONS.HR_POSITIONS_MANAGE),
  validate([idParam, body('active').isBoolean().withMessage('قيمة التفعيل مطلوبة')]),
  c.setPositionStatusHandler
);

/* ==================== CONTRACTS ==================== */
router.get(
  '/contracts',
  requirePermission(PERMISSIONS.HR_CONTRACTS_VIEW),
  validate([
    query('employeeId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['draft', 'active', 'expired', 'terminated']),
  ]),
  c.listContractsHandler
);
router.get('/contracts/:id', requirePermission(PERMISSIONS.HR_CONTRACTS_VIEW), validate([idParam]), c.getContractDetailHandler);
router.post(
  '/contracts',
  requirePermission(PERMISSIONS.HR_CONTRACTS_MANAGE),
  validate([
    body('employee').isMongoId().withMessage('الموظف مطلوب'),
    body('contractType').isIn(['permanent', 'temporary', 'probation', 'part_time', 'contract']).withMessage('نوع العقد غير صحيح'),
    body('startDate').isISO8601().withMessage('تاريخ البداية مطلوب'),
    body('endDate').optional({ values: 'falsy' }).isISO8601(),
    body('baseSalary').isFloat({ min: 0 }).withMessage('الراتب الأساسي مطلوب'),
    body('workingHoursPerWeek').optional({ values: 'falsy' }).isInt({ min: 1, max: 60 }),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
  ]),
  c.createContractHandler
);
router.patch('/contracts/:id/activate', requirePermission(PERMISSIONS.HR_CONTRACTS_MANAGE), validate([idParam]), c.activateContractHandler);
router.patch(
  '/contracts/:id/terminate',
  requirePermission(PERMISSIONS.HR_CONTRACTS_MANAGE),
  validate([idParam, body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الإنهاء مطلوب')]),
  c.terminateContractHandler
);

/* ==================== SHIFTS / SCHEDULES / HOLIDAYS ==================== */
router.get('/shifts', requirePermission(PERMISSIONS.HR_SCHEDULES_VIEW), c.listShiftsHandler);
router.post(
  '/shifts',
  requirePermission(PERMISSIONS.HR_SCHEDULES_MANAGE),
  validate([
    body('code').isString().trim().isLength({ min: 2, max: 30 }).withMessage('رمز الوردية مطلوب'),
    body('name').isString().trim().isLength({ min: 2, max: 60 }).withMessage('اسم الوردية مطلوب'),
    body('startTime').matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('وقت البداية بصيغة HH:mm'),
    body('endTime').matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('وقت النهاية بصيغة HH:mm'),
    body('crossesMidnight').optional().isBoolean(),
    body('gracePeriodMinutes').optional({ values: 'falsy' }).isInt({ min: 0, max: 240 }),
  ]),
  c.createShiftHandler
);
router.put('/shifts/:id', requirePermission(PERMISSIONS.HR_SCHEDULES_MANAGE), validate([idParam]), c.updateShiftHandler);

router.get(
  '/schedules',
  requirePermission(PERMISSIONS.HR_SCHEDULES_VIEW),
  validate([
    query('employeeId').optional({ values: 'falsy' }).isMongoId(),
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.listSchedulesHandler
);
router.post(
  '/schedules',
  requirePermission(PERMISSIONS.HR_SCHEDULES_MANAGE),
  validate([
    body('employee').isMongoId().withMessage('الموظف مطلوب'),
    body('branch').isMongoId().withMessage('الفرع مطلوب'),
    body('shift').isMongoId().withMessage('الوردية مطلوبة'),
    body('daysOfWeek').isArray({ min: 1, max: 7 }).withMessage('أيام العمل مطلوبة'),
    body('daysOfWeek.*').isIn(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']),
    body('effectiveFrom').isISO8601().withMessage('تاريخ السريان مطلوب'),
    body('effectiveTo').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.createScheduleHandler
);
router.delete('/schedules/:id', requirePermission(PERMISSIONS.HR_SCHEDULES_MANAGE), validate([idParam]), c.deleteScheduleHandler);

router.get(
  '/holidays',
  requireAnyPermission(PERMISSIONS.HR_SCHEDULES_VIEW, PERMISSIONS.HR_LEAVE_REQUEST),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.listHolidaysHandler
);
router.post(
  '/holidays',
  requirePermission(PERMISSIONS.HR_SCHEDULES_MANAGE),
  validate([
    body('name').isString().trim().isLength({ min: 2, max: 80 }).withMessage('اسم العطلة مطلوب'),
    body('date').isISO8601().withMessage('تاريخ العطلة مطلوب'),
    body('branch').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.createHolidayHandler
);
router.put('/holidays/:id', requirePermission(PERMISSIONS.HR_SCHEDULES_MANAGE), validate([idParam]), c.updateHolidayHandler);
router.delete('/holidays/:id', requirePermission(PERMISSIONS.HR_SCHEDULES_MANAGE), validate([idParam]), c.deleteHolidayHandler);

/* ==================== ATTENDANCE ==================== */
router.post('/attendance/check-in', authorize(...STAFF_ROLES), c.checkInMeHandler);
router.post('/attendance/check-out', authorize(...STAFF_ROLES), c.checkOutMeHandler);
router.post(
  '/attendance/manual-check-in',
  requirePermission(PERMISSIONS.HR_ATTENDANCE_CREATE),
  validate([body('employeeId').isMongoId().withMessage('الموظف مطلوب')]),
  c.checkInForHandler
);
router.post(
  '/attendance/manual-check-out',
  requirePermission(PERMISSIONS.HR_ATTENDANCE_CREATE),
  validate([body('employeeId').isMongoId().withMessage('الموظف مطلوب')]),
  c.checkOutForHandler
);
router.get(
  '/attendance',
  requireAnyPermission(PERMISSIONS.HR_ATTENDANCE_VIEW, PERMISSIONS.HR_LEAVE_REQUEST),
  validate([
    query('employeeId').optional({ values: 'falsy' }).isMongoId(),
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('date').optional({ values: 'falsy' }).isISO8601(),
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
    query('status').optional({ values: 'falsy' }).isIn(['present', 'late', 'half_day', 'absent', 'incomplete', 'leave', 'off_day', 'holiday']),
  ]),
  c.listAttendanceHandler
);
router.post(
  '/attendance',
  requirePermission(PERMISSIONS.HR_ATTENDANCE_CREATE),
  validate([
    body('employeeId').isMongoId().withMessage('الموظف مطلوب'),
    body('date').isISO8601().withMessage('التاريخ مطلوب'),
    body('checkInAt').optional({ values: 'falsy' }).isISO8601(),
    body('checkOutAt').optional({ values: 'falsy' }).isISO8601(),
    body('attendanceStatus').optional({ values: 'falsy' }).isIn(['present', 'late', 'half_day', 'absent', 'off_day', 'holiday', 'leave']),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  ]),
  c.createManualAttendanceHandler
);
router.post(
  '/attendance/:id/corrections',
  requireAnyPermission(PERMISSIONS.HR_ATTENDANCE_CORRECT, PERMISSIONS.HR_LEAVE_REQUEST),
  validate([
    idParam,
    body('proposedCheckInAt').optional({ values: 'falsy' }).isISO8601(),
    body('proposedCheckOutAt').optional({ values: 'falsy' }).isISO8601(),
    body('reason').isString().trim().isLength({ min: 5, max: 500 }).withMessage('سبب التصحيح مطلوب (٥ أحرف على الأقل)'),
  ]),
  c.requestCorrectionHandler
);
router.patch(
  '/corrections/:id/decide',
  requirePermission(PERMISSIONS.HR_ATTENDANCE_APPROVE),
  validate([
    idParam,
    body('decision').isIn(['approve', 'reject']).withMessage('القرار مطلوب'),
    body('reviewNotes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  ]),
  c.decideCorrectionHandler
);
router.get(
  '/corrections',
  requireAnyPermission(PERMISSIONS.HR_ATTENDANCE_VIEW, PERMISSIONS.HR_LEAVE_REQUEST),
  validate([query('status').optional({ values: 'falsy' }).isIn(['pending', 'approved', 'rejected'])]),
  c.listCorrectionsHandler
);

/* ==================== LEAVE ==================== */
router.get('/leave-types', requireAnyPermission(PERMISSIONS.HR_LEAVE_REQUEST, PERMISSIONS.HR_LEAVE_APPROVE), c.listLeaveTypesHandler);
router.post(
  '/leave-types',
  requirePermission(PERMISSIONS.HR_LEAVE_APPROVE),
  validate([
    body('code').isString().trim().isLength({ min: 2, max: 30 }).withMessage('رمز النوع مطلوب'),
    body('name').isString().trim().isLength({ min: 2, max: 60 }).withMessage('اسم النوع مطلوب'),
    body('paid').optional().isBoolean(),
    body('maxDays').optional({ values: 'falsy' }).isInt({ min: 1, max: 365 }),
  ]),
  c.createLeaveTypeHandler
);
router.put('/leave-types/:id', requirePermission(PERMISSIONS.HR_LEAVE_APPROVE), validate([idParam]), c.updateLeaveTypeHandler);

router.get(
  '/balances',
  requireAnyPermission(PERMISSIONS.HR_LEAVE_VIEW, PERMISSIONS.HR_LEAVE_REQUEST),
  validate([
    query('employeeId').optional({ values: 'falsy' }).isMongoId(),
    query('year').optional({ values: 'falsy' }).isInt({ min: 2000, max: 2100 }),
  ]),
  c.listBalancesHandler
);
router.post(
  '/balances/allocate',
  requirePermission(PERMISSIONS.HR_LEAVE_APPROVE),
  validate([
    body('employee').isMongoId().withMessage('الموظف مطلوب'),
    body('leaveTypeId').isMongoId().withMessage('نوع الإجازة مطلوب'),
    body('year').isInt({ min: 2000, max: 2100 }).withMessage('السنة مطلوبة'),
    body('allocatedDays').isInt({ min: 0, max: 365 }).withMessage('الأيام المخصصة مطلوبة'),
    body('carryOverDays').optional({ values: 'falsy' }).isInt({ min: 0, max: 365 }),
  ]),
  c.allocateBalanceHandler
);

router.post(
  '/leave-requests',
  requirePermission(PERMISSIONS.HR_LEAVE_REQUEST),
  validate([
    body('leaveTypeId').isMongoId().withMessage('نوع الإجازة مطلوب'),
    body('startDate').isISO8601().withMessage('تاريخ البداية مطلوب'),
    body('endDate').isISO8601().withMessage('تاريخ النهاية مطلوب'),
    body('reason').isString().trim().isLength({ min: 5, max: 1000 }).withMessage('السبب مطلوب (٥ أحرف على الأقل)'),
    body('employeeId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.submitLeaveRequestHandler
);
router.get(
  '/leave-requests',
  requireAnyPermission(PERMISSIONS.HR_LEAVE_VIEW, PERMISSIONS.HR_LEAVE_REQUEST),
  validate([
    query('employeeId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['draft', 'pending', 'approved', 'rejected', 'cancelled']),
  ]),
  c.listLeaveRequestsHandler
);
router.patch('/leave-requests/:id/approve', requirePermission(PERMISSIONS.HR_LEAVE_APPROVE), validate([idParam]), c.approveLeaveRequestHandler);
router.patch(
  '/leave-requests/:id/reject',
  requirePermission(PERMISSIONS.HR_LEAVE_APPROVE),
  validate([idParam, body('rejectionReason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الرفض مطلوب')]),
  c.rejectLeaveRequestHandler
);
router.patch(
  '/leave-requests/:id/cancel',
  requireAnyPermission(PERMISSIONS.HR_LEAVE_REQUEST, PERMISSIONS.HR_LEAVE_APPROVE),
  validate([idParam, body('cancellationReason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  c.cancelLeaveRequestHandler
);

/* ==================== SELF-SERVICE (/me) ==================== */
router.get(
  '/me/attendance',
  requireAnyPermission(PERMISSIONS.HR_LEAVE_REQUEST, PERMISSIONS.HR_ATTENDANCE_CREATE),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.myAttendanceHandler
);
router.get('/me/balances', requirePermission(PERMISSIONS.HR_LEAVE_REQUEST), validate([query('year').optional({ values: 'falsy' }).isInt()]), c.myBalancesHandler);
router.get(
  '/me/leave-requests',
  requirePermission(PERMISSIONS.HR_LEAVE_REQUEST),
  validate([query('status').optional({ values: 'falsy' }).isIn(['draft', 'pending', 'approved', 'rejected', 'cancelled'])]),
  c.myLeaveRequestsHandler
);

/* ==================== PAYROLL ==================== */
router.get('/payroll/periods', requirePermission(PERMISSIONS.HR_PAYROLL_VIEW), c.listPeriodsHandler);
router.post(
  '/payroll/periods',
  requirePermission(PERMISSIONS.HR_PAYROLL_CALCULATE),
  validate([
    body('from').isISO8601().withMessage('بداية الدورة مطلوبة'),
    body('to').isISO8601().withMessage('نهاية الدورة مطلوبة'),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  ]),
  c.createPeriodHandler
);
router.post('/payroll/periods/:id/calculate', requirePermission(PERMISSIONS.HR_PAYROLL_CALCULATE), validate([idParam]), c.calculatePeriodHandler);
router.patch('/payroll/periods/:id/approve', requirePermission(PERMISSIONS.HR_PAYROLL_APPROVE), validate([idParam]), c.approvePeriodHandler);
router.patch('/payroll/periods/:id/pay', requirePermission(PERMISSIONS.HR_PAYROLL_PAY), validate([idParam]), c.payPeriodHandler);
router.patch('/payroll/periods/:id/post', requirePermission(PERMISSIONS.HR_PAYROLL_POST), validate([idParam]), c.postPeriodHandler);
router.patch('/payroll/periods/:id/close', requirePermission(PERMISSIONS.HR_PAYROLL_APPROVE), validate([idParam]), c.closePeriodHandler);

router.get(
  '/payroll/records',
  requirePermission(PERMISSIONS.HR_PAYROLL_VIEW),
  validate([
    query('employeeId').optional({ values: 'falsy' }).isMongoId(),
    query('periodId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['calculated', 'approved', 'paid']),
  ]),
  c.listPayrollRecordsHandler
);
router.get('/payroll/records/:id', requirePermission(PERMISSIONS.HR_PAYROLL_VIEW), validate([idParam]), c.getPayrollDetailHandler);
router.get('/payroll/payslips/:id', authorize(...STAFF_ROLES), validate([idParam]), c.getPayslipHandler);

/* ==================== REPORTS ==================== */
router.get(
  '/reports/attendance',
  requirePermission(PERMISSIONS.HR_REPORTS_VIEW),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
    query('department').optional({ values: 'falsy' }).isMongoId(),
    query('branch').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.attendanceReportHandler
);
router.get(
  '/reports/leave',
  requirePermission(PERMISSIONS.HR_REPORTS_VIEW),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.leaveReportHandler
);
router.get(
  '/reports/payroll',
  requirePermission(PERMISSIONS.HR_REPORTS_VIEW),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.payrollReportHandler
);

export default router;
