import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { PERMISSIONS } from '../constants/permissions';
import { protect, requirePermission, requireAnyPermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as c from '../controllers/inpatientController';

const router = Router();
router.use(protect);

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');
const admissionIdParam = param('admissionId').isMongoId().withMessage('معرف التنويم غير صالح');

const anyInpatientView = [
  PERMISSIONS.INPATIENT_VIEW,
  PERMISSIONS.INPATIENT_BED_VIEW,
  PERMISSIONS.INPATIENT_CLINICAL_VIEW,
  PERMISSIONS.INPATIENT_ANALYTICS_VIEW,
  PERMISSIONS.INPATIENT_BILLING_VIEW,
  PERMISSIONS.INPATIENT_ADMISSION_APPROVE,
];

/* Staff picker for the admission screens: name + role only */
router.get(
  '/staff',
  requireAnyPermission(PERMISSIONS.INPATIENT_NURSE_ASSIGN, PERMISSIONS.INPATIENT_DOCTOR_ASSIGN),
  c.listAssignableStaffHandler
);

/* ==================== WARD ==================== */
router.get(
  '/wards',
  requireAnyPermission(anyInpatientView[0], anyInpatientView[1], anyInpatientView[2], anyInpatientView[6]),
  validate([
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('active').optional({ values: 'falsy' }).isIn(['true', 'false']),
    query('wardType').optional({ values: 'falsy' }).isString(),
  ]),
  c.listWardsHandler
);
router.get('/wards/:id', requireAnyPermission(anyInpatientView[0], anyInpatientView[1], anyInpatientView[2]), validate([idParam]), c.getWardHandler);
router.post(
  '/wards',
  requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE),
  validate([
    body('wardCode').isString().trim().notEmpty().withMessage('رمز الجناح مطلوب'),
    body('name').isString().trim().notEmpty().withMessage('اسم الجناح مطلوب'),
    body('branch').isMongoId().withMessage('الفرع مطلوب'),
    body('department').optional({ values: 'falsy' }).isMongoId(),
    body('wardType').optional({ values: 'falsy' }).isString(),
    body('floor').optional({ values: 'falsy' }).isInt(),
    body('genderPolicy').optional({ values: 'falsy' }).isIn(['mixed', 'male', 'female']),
  ]),
  c.createWardHandler
);
router.put('/wards/:id', requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE), validate([idParam]), c.updateWardHandler);
router.patch('/wards/:id/active', requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE), validate([idParam, body('active').isBoolean()]), c.setWardActiveHandler);

/* ==================== ROOM ==================== */
router.get(
  '/rooms',
  requireAnyPermission(anyInpatientView[0], anyInpatientView[1], anyInpatientView[2]),
  validate([
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isString(),
  ]),
  c.listRoomsHandler
);
router.post(
  '/rooms',
  requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE),
  validate([
    body('roomNumber').isString().trim().notEmpty().withMessage('رقم الغرفة مطلوب'),
    body('ward').isMongoId().withMessage('الجناح مطلوب'),
    body('capacity').isInt({ min: 1, max: 200 }).withMessage('سعة الغرفة بين 1 و 200'),
    body('roomType').optional({ values: 'falsy' }).isString(),
  ]),
  c.createRoomHandler
);
router.put('/rooms/:id', requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE), validate([idParam]), c.updateRoomHandler);
router.patch('/rooms/:id/status', requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE), validate([idParam, body('status').isString().notEmpty()]), c.setRoomStatusHandler);

/* ==================== BED ==================== */
router.get(
  '/beds',
  requireAnyPermission(anyInpatientView[0], anyInpatientView[1], anyInpatientView[2]),
  validate([
    query('roomId').optional({ values: 'falsy' }).isMongoId(),
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isString(),
  ]),
  c.listBedsHandler
);
router.get(
  '/beds/availability',
  requireAnyPermission(anyInpatientView[0], anyInpatientView[1]),
  validate([
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
    query('bedType').optional({ values: 'falsy' }).isString(),
  ]),
  c.bedAvailabilityHandler
);
router.post(
  '/beds',
  requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE),
  validate([
    body('bedNumber').isString().trim().notEmpty().withMessage('رقم السرير مطلوب'),
    body('room').isMongoId().withMessage('الغرفة مطلوبة'),
    body('bedType').optional({ values: 'falsy' }).isString(),
    body('status').optional({ values: 'falsy' }).isIn(['available', 'reserved', 'maintenance', 'blocked', 'inactive']),
  ]),
  c.createBedHandler
);
router.put('/beds/:id', requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE), validate([idParam]), c.updateBedHandler);
router.patch(
  '/beds/:id/status',
  requirePermission(PERMISSIONS.INPATIENT_BED_MANAGE),
  validate([
    idParam,
    body('status').isIn(['available', 'reserved', 'maintenance', 'blocked', 'inactive']).withMessage('حالة سرير غير صحيحة'),
    body('maintenanceReason').optional({ values: 'falsy' }).isString(),
  ]),
  c.setBedStatusHandler
);

/* ==================== ADMISSION REQUESTS ==================== */
router.get(
  '/requests',
  requireAnyPermission(anyInpatientView[0], anyInpatientView[2], PERMISSIONS.INPATIENT_ADMISSION_REQUEST, PERMISSIONS.INPATIENT_ADMISSION_APPROVE),
  validate([
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['requested', 'approved', 'rejected', 'cancelled', 'converted']),
  ]),
  c.listAdmissionRequestsHandler
);
router.get('/requests/:id', requireAnyPermission(anyInpatientView[0], PERMISSIONS.INPATIENT_ADMISSION_APPROVE), validate([idParam]), c.getAdmissionRequestHandler);
router.post(
  '/requests',
  requireAnyPermission(PERMISSIONS.INPATIENT_ADMISSION_REQUEST, PERMISSIONS.INPATIENT_ADMISSION_APPROVE),
  validate([
    body('patient').isMongoId().withMessage('المريض مطلوب'),
    body('reason').isString().trim().isLength({ min: 3, max: 1000 }).withMessage('سبب التنويم مطلوب'),
    body('branch').optional({ values: 'falsy' }).isMongoId(),
    body('requestedWard').optional({ values: 'falsy' }).isMongoId(),
    body('admissionType').optional({ values: 'falsy' }).isIn(['planned', 'emergency', 'transfer']),
    body('priority').optional({ values: 'falsy' }).isIn(['routine', 'urgent', 'emergency']),
    body('referringDoctor').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.createAdmissionRequestHandler
);
router.patch('/requests/:id/approve', requirePermission(PERMISSIONS.INPATIENT_ADMISSION_APPROVE), validate([idParam]), c.approveAdmissionRequestHandler);
router.patch('/requests/:id/reject', requirePermission(PERMISSIONS.INPATIENT_ADMISSION_APPROVE), validate([idParam, body('reason').isString().trim().notEmpty()]), c.rejectAdmissionRequestHandler);
router.patch('/requests/:id/cancel', requireAnyPermission(PERMISSIONS.INPATIENT_ADMISSION_REQUEST, PERMISSIONS.INPATIENT_ADMISSION_APPROVE), validate([idParam]), c.cancelAdmissionRequestHandler);

/* ==================== ADMISSIONS ==================== */
router.get(
  '/admissions',
  requireAnyPermission(...anyInpatientView),
  validate([
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
    query('doctorId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['admitted', 'on_leave', 'transferred', 'ready_for_discharge', 'discharged', 'cancelled']),
  ]),
  c.listAdmissionsHandler
);
router.get('/admissions/:id', requireAnyPermission(...anyInpatientView), validate([idParam]), c.getAdmissionHandler);
router.post(
  '/admissions',
  requireAnyPermission(PERMISSIONS.INPATIENT_ADMISSION_REQUEST, PERMISSIONS.INPATIENT_ADMISSION_APPROVE),
  validate([
    body('patient').isMongoId().withMessage('المريض مطلوب'),
    body('branch').isMongoId().withMessage('الفرع مطلوب'),
    body('bed').isMongoId().withMessage('السرير مطلوب'),
    body('admissionReason').isString().trim().isLength({ min: 3, max: 1000 }).withMessage('سبب التنويم مطلوب'),
    body('admissionRequest').optional({ values: 'falsy' }).isMongoId(),
    body('admissionType').optional({ values: 'falsy' }).isIn(['planned', 'emergency', 'transfer']),
    body('priority').optional({ values: 'falsy' }).isIn(['routine', 'urgent', 'emergency']),
    body('admittingDoctor').optional({ values: 'falsy' }).isMongoId(),
    body('attendingDoctor').optional({ values: 'falsy' }).isMongoId(),
    body('expectedDischargeDate').optional({ values: 'falsy' }).isISO8601(),
    body('insuranceCompany').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.admitHandler
);
router.patch('/admissions/:id/cancel', requirePermission(PERMISSIONS.INPATIENT_DISCHARGE), validate([idParam, body('reason').isString().trim()]), c.cancelAdmissionHandler);
router.patch('/admissions/:id/on-leave', requirePermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE), validate([idParam]), c.admissionOnLeaveHandler);
router.patch('/admissions/:id/return', requirePermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE), validate([idParam]), c.admissionReturnHandler);
router.patch(
  '/admissions/:id/attending-doctor',
  requirePermission(PERMISSIONS.INPATIENT_DOCTOR_ASSIGN),
  validate([idParam, body('doctorId').isMongoId().withMessage('الطبيب مطلوب')]),
  c.assignAttendingDoctorHandler
);
router.patch(
  '/admissions/:id/consulting-doctor',
  requirePermission(PERMISSIONS.INPATIENT_DOCTOR_ASSIGN),
  validate([idParam, body('doctorId').isMongoId().withMessage('الطبيب مطلوب')]),
  c.addConsultingDoctorHandler
);
router.patch(
  '/admissions/:id/nurse',
  requirePermission(PERMISSIONS.INPATIENT_NURSE_ASSIGN),
  validate([
    idParam,
    body('employeeId').isMongoId().withMessage('الموظف مطلوب'),
    body('role').optional({ values: 'falsy' }).isIn(['primary_nurse', 'assigned_nurse']),
    body('shift').optional({ values: 'falsy' }).isString(),
  ]),
  c.assignNurseHandler
);

/* ==================== TRANSFERS ==================== */
router.get(
  '/transfers',
  requireAnyPermission(anyInpatientView[0], anyInpatientView[2], PERMISSIONS.INPATIENT_TRANSFER_REQUEST, PERMISSIONS.INPATIENT_TRANSFER_APPROVE),
  validate([
    query('admissionId').optional({ values: 'falsy' }).isMongoId(),
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['requested', 'approved', 'completed', 'cancelled']),
  ]),
  c.listTransfersHandler
);
router.post(
  '/transfers',
  requireAnyPermission(PERMISSIONS.INPATIENT_TRANSFER_REQUEST, PERMISSIONS.INPATIENT_TRANSFER_APPROVE),
  validate([
    body('admission').isMongoId().withMessage('التنويم مطلوب'),
    body('toBed').isMongoId().withMessage('السرير الهدف مطلوب'),
    body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('سبب التحويل مطلوب'),
  ]),
  c.requestTransferHandler
);
router.patch('/transfers/:id/approve', requirePermission(PERMISSIONS.INPATIENT_TRANSFER_APPROVE), validate([idParam]), c.approveTransferHandler);
router.patch('/transfers/:id/complete', requirePermission(PERMISSIONS.INPATIENT_TRANSFER_APPROVE), validate([idParam]), c.completeTransferHandler);
router.patch('/transfers/:id/cancel', requireAnyPermission(PERMISSIONS.INPATIENT_TRANSFER_REQUEST, PERMISSIONS.INPATIENT_TRANSFER_APPROVE), validate([idParam, body('reason').isString().trim()]), c.cancelTransferHandler);

/* ==================== CLINICAL ==================== */
router.get(
  '/encounters',
  requireAnyPermission(...anyInpatientView),
  validate([
    query('admissionId').optional({ values: 'falsy' }).isMongoId(),
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
    query('doctorId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['draft', 'finalized']),
  ]),
  c.listEncountersHandler
);
router.post(
  '/encounters',
  requireAnyPermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE, PERMISSIONS.INPATIENT_DOCTOR_ASSIGN),
  validate([
    body('admission').isMongoId().withMessage('التنويم مطلوب'),
    body('encounterType').optional({ values: 'falsy' }).isIn(['round', 'consultation', 'progress_note', 'procedure', 'other']),
  ]),
  c.createEncounterHandler
);
router.put('/encounters/:id', requirePermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE), validate([idParam]), c.updateEncounterHandler);
router.patch('/encounters/:id/finalize', requirePermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE), validate([idParam]), c.finalizeEncounterHandler);

router.get(
  '/progress-notes',
  requireAnyPermission(...anyInpatientView),
  validate([
    query('admissionId').optional({ values: 'falsy' }).isMongoId(),
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.listProgressNotesHandler
);
router.post(
  '/progress-notes',
  requirePermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE),
  validate([body('admission').isMongoId().withMessage('التنويم مطلوب')]),
  c.createProgressNoteHandler
);
router.put('/progress-notes/:id', requirePermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE), validate([idParam]), c.updateProgressNoteHandler);
router.patch('/progress-notes/:id/finalize', requirePermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE), validate([idParam]), c.finalizeProgressNoteHandler);
router.patch('/progress-notes/:id/amend', requirePermission(PERMISSIONS.INPATIENT_CLINICAL_WRITE), validate([idParam, body('note').isString().trim().notEmpty()]), c.amendProgressNoteHandler);

router.get(
  '/vitals',
  requireAnyPermission(...anyInpatientView),
  validate([
    query('admissionId').optional({ values: 'falsy' }).isMongoId(),
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.listVitalsHandler
);
router.get(
  '/vitals/latest',
  requireAnyPermission(...anyInpatientView),
  validate([
    query('admissionId').optional({ values: 'falsy' }).isMongoId(),
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.latestVitalsHandler
);
router.post(
  '/vitals',
  requirePermission(PERMISSIONS.INPATIENT_VITALS_WRITE),
  validate([body('admission').isMongoId().withMessage('التنويم مطلوب')]),
  c.recordVitalHandler
);

router.get(
  '/medications',
  requireAnyPermission(...anyInpatientView, PERMISSIONS.INPATIENT_MEDICATION_ADMIN),
  validate([
    query('admissionId').optional({ values: 'falsy' }).isMongoId(),
    query('patientId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isIn(['scheduled', 'administered', 'missed', 'held', 'cancelled']),
  ]),
  c.listMedAdministrationsHandler
);
router.post(
  '/medications',
  requirePermission(PERMISSIONS.INPATIENT_MEDICATION_ADMIN),
  validate([
    body('admission').isMongoId().withMessage('التنويم مطلوب'),
    body('medication').isMongoId().withMessage('الدواء مطلوب'),
    body('dose').isString().trim().notEmpty().withMessage('الجرعة مطلوبة'),
    body('route').optional({ values: 'falsy' }).isIn(['PO', 'IV', 'IM', 'SC', 'SL', 'TOPICAL', 'INHALED', 'RECTAL', 'OTHER']),
  ]),
  c.scheduleMedicationHandler
);
router.patch('/medications/:id/administer', requirePermission(PERMISSIONS.INPATIENT_MEDICATION_ADMIN), validate([idParam]), c.administerMedicationHandler);
router.patch(
  '/medications/:id/status',
  requirePermission(PERMISSIONS.INPATIENT_MEDICATION_ADMIN),
  validate([idParam, body('status').isIn(['missed', 'held', 'cancelled']).withMessage('حالة غير صحيحة')]),
  c.updateMedAdminStatusHandler
);

/* ==================== DISCHARGE ==================== */
router.get('/discharge-plan/:admissionId', requireAnyPermission(...anyInpatientView), validate([admissionIdParam]), c.getDischargePlanHandler);
router.put(
  '/discharge-plan/:admissionId',
  requirePermission(PERMISSIONS.INPATIENT_DISCHARGE),
  validate([
    admissionIdParam,
    body('dischargeReadiness').optional({ values: 'falsy' }).isIn(['not_ready', 'planned', 'ready']),
    body('followUpRequired').optional().isBoolean(),
  ]),
  c.upsertDischargePlanHandler
);
router.get('/discharge-summary/:admissionId', requireAnyPermission(...anyInpatientView), validate([admissionIdParam]), c.getDischargeSummaryHandler);
router.post(
  '/discharge-summaries',
  requirePermission(PERMISSIONS.INPATIENT_DISCHARGE_SUMMARY),
  validate([
    body('admission').isMongoId().withMessage('التنويم مطلوب'),
    body('dischargeDisposition').isIn(['home', 'transfer_to_hospital', 'transfer_to_icu', 'against_medical_advice', 'deceased', 'other']).withMessage('جهة الخروج مطلوبة'),
  ]),
  c.createDischargeSummaryHandler
);
router.put('/discharge-summaries/:id', requirePermission(PERMISSIONS.INPATIENT_DISCHARGE_SUMMARY), validate([idParam]), c.updateDischargeSummaryHandler);
router.patch('/discharge-summaries/:id/sign', requirePermission(PERMISSIONS.INPATIENT_DISCHARGE_SUMMARY), validate([idParam]), c.signDischargeSummaryHandler);
router.patch('/discharge-summaries/:id/amend', requirePermission(PERMISSIONS.INPATIENT_DISCHARGE_SUMMARY), validate([idParam, body('note').isString().trim().notEmpty()]), c.amendDischargeSummaryHandler);
router.post(
  '/admissions/:id/discharge',
  requirePermission(PERMISSIONS.INPATIENT_DISCHARGE),
  validate([idParam, body('disposition').optional({ values: 'falsy' }).isIn(['home', 'transfer_to_hospital', 'transfer_to_icu', 'against_medical_advice', 'deceased', 'other'])]),
  c.processDischargeHandler
);

/* ==================== ANALYTICS ==================== */
router.get(
  '/analytics/dashboard',
  requireAnyPermission(PERMISSIONS.INPATIENT_ANALYTICS_VIEW, PERMISSIONS.INPATIENT_BILLING_VIEW),
  validate([
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.inpatientDashboardHandler
);
router.get(
  '/analytics/occupancy',
  requireAnyPermission(PERMISSIONS.INPATIENT_ANALYTICS_VIEW, PERMISSIONS.INPATIENT_BILLING_VIEW),
  validate([
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.occupancyAnalyticsHandler
);
router.get(
  '/analytics/admissions',
  requireAnyPermission(PERMISSIONS.INPATIENT_ANALYTICS_VIEW, PERMISSIONS.INPATIENT_BILLING_VIEW),
  validate([
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.admissionTrendAnalyticsHandler
);
router.get(
  '/analytics/discharges',
  requireAnyPermission(PERMISSIONS.INPATIENT_ANALYTICS_VIEW, PERMISSIONS.INPATIENT_BILLING_VIEW),
  validate([
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
  ]),
  c.dischargeTrendAnalyticsHandler
);
router.get(
  '/analytics/census',
  requireAnyPermission(PERMISSIONS.INPATIENT_ANALYTICS_VIEW, PERMISSIONS.INPATIENT_BILLING_VIEW),
  validate([
    query('branchId').optional({ values: 'falsy' }).isMongoId(),
    query('wardId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  c.censusAnalyticsHandler
);

export default router;
