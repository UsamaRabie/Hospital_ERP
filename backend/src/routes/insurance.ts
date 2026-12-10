import { Router, Request, Response, NextFunction } from 'express';
import { body, param, query } from 'express-validator';
import { PERMISSIONS } from '../constants/permissions';
import { protect, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as insuranceService from '../services/insuranceService';

const router = Router();
router.use(protect);

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');

/* ==================== COMPANIES ==================== */
router.post(
  '/companies',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE_COMPANIES),
  validate([
    body('name').isString().trim().isLength({ min: 1, max: 120 }).withMessage('اسم الشركة مطلوب'),
    body('licenseNumber').optional({ values: 'falsy' }).isString().trim().withMessage('رقم الترخيص غير صالح'),
    body('contactName').optional({ values: 'falsy' }).isString().trim().withMessage('اسم جهة الاتصال غير صالح'),
    body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
    body('email').optional({ values: 'falsy' }).isEmail().withMessage('بريد غير صالح'),
    body('address').optional({ values: 'falsy' }).isString().trim().withMessage('العنوان غير صالح'),
    body('notes').optional({ values: 'falsy' }).isString().trim().withMessage('الملاحظات غير صالحة'),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.createCompany(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/companies',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([
    query('isActive').optional({ values: 'falsy' }).isBoolean().toBoolean(),
    query('search').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { isActive, search } = req.query;
    const result = await insuranceService.listCompanies({
      isActive: isActive !== undefined ? String(isActive) === 'true' : undefined,
      search: search as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/companies/:id',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.getCompany(req.params.id);
    res.json({ data: result });
  }
);

router.put(
  '/companies/:id',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE_COMPANIES),
  validate([
    idParam,
    body('name').optional({ values: 'falsy' }).isString().trim().isLength({ min: 1, max: 120 }),
    body('licenseNumber').optional({ values: 'falsy' }).isString().trim(),
    body('contactName').optional({ values: 'falsy' }).isString().trim(),
    body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
    body('email').optional({ values: 'falsy' }).isEmail().withMessage('بريد غير صالح'),
    body('address').optional({ values: 'falsy' }).isString().trim(),
    body('isActive').optional({ values: 'falsy' }).isBoolean(),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.updateCompany(req.params.id, req.body);
    res.json({ data: result });
  }
);

router.patch(
  '/companies/:id/toggle-active',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE_COMPANIES),
  validate([idParam, body('isActive').isBoolean().withMessage('حالة التفعيل مطلوبة')]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.toggleCompanyActive(
      req.params.id,
      req.body.isActive
    );
    res.json({ data: result });
  }
);

router.get(
  '/companies/:id/stats',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.getCompanyStats(req.params.id);
    res.json({ data: result });
  }
);

/* ==================== PLANS ==================== */
router.post(
  '/plans',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE_PLANS),
  validate([
    body('insurer').isMongoId().withMessage('معرف شركة التأمين غير صالح'),
    body('name').optional({ values: 'falsy' }).isString().trim().withMessage('اسم الخطة غير صالح'),
    body('code').optional({ values: 'falsy' }).isString().trim().withMessage('رمز الخطة غير صالح'),
    body('planType').optional({ values: 'falsy' }).isIn(['basic', 'standard', 'premium', 'corporate']).withMessage('نوع الخطة غير صالح'),
    body('coveragePercent').optional({ values: 'falsy' }).isFloat({ min: 0, max: 100 }).withMessage('نسبة التغطية بين 0 و 100'),
    body('annualLimit').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('الحد السنوي غير صالح'),
    body('visitLimit').optional({ values: 'falsy' }).isInt({ min: 0 }).withMessage('حد الزيارات غير صالح'),
    body('deductible').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('المبلغ المدفوع مسبقاً غير صالح'),
    body('copay').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('المساهمة غير صالحة'),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.createPlan(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/plans',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([
    query('insurer').optional({ values: 'falsy' }).isMongoId(),
    query('planType').optional({ values: 'falsy' }).isString().trim(),
    query('isActive').optional({ values: 'falsy' }).isBoolean().toBoolean(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { insurer, planType, isActive } = req.query;
    const result = await insuranceService.listPlans({
      insurer: insurer as string | undefined,
      planType: planType as string | undefined,
      isActive: isActive !== undefined ? String(isActive) === 'true' : undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/plans/:id',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.getPlan(req.params.id);
    res.json({ data: result });
  }
);

router.put(
  '/plans/:id',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE_PLANS),
  validate([
    idParam,
    body('insurer').optional({ values: 'falsy' }).isMongoId().withMessage('معرف شركة التأمين غير صالح'),
    body('name').optional({ values: 'falsy' }).isString().trim(),
    body('code').optional({ values: 'falsy' }).isString().trim(),
    body('planType').optional({ values: 'falsy' }).isIn(['basic', 'standard', 'premium', 'corporate']),
    body('coveragePercent').optional({ values: 'falsy' }).isFloat({ min: 0, max: 100 }),
    body('annualLimit').optional({ values: 'falsy' }).isFloat({ min: 0 }),
    body('visitLimit').optional({ values: 'falsy' }).isInt({ min: 0 }),
    body('deductible').optional({ values: 'falsy' }).isFloat({ min: 0 }),
    body('copay').optional({ values: 'falsy' }).isFloat({ min: 0 }),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.updatePlan(req.params.id, req.body);
    res.json({ data: result });
  }
);

router.patch(
  '/plans/:id/toggle-active',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE_PLANS),
  validate([idParam, body('isActive').isBoolean().withMessage('حالة التفعيل مطلوبة')]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.togglePlanActive(
      req.params.id,
      req.body.isActive
    );
    res.json({ data: result });
  }
);

/* ==================== POLICIES ==================== */
router.post(
  '/policies',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE_POLICIES),
  validate([
    body('patient').isMongoId().withMessage('معرف المريض غير صالح'),
    body('insurer').isMongoId().withMessage('معرف شركة التأمين غير صالح'),
    body('plan').isMongoId().withMessage('معرف الخطة غير صالح'),
    body('memberNumber').isString().trim().isLength({ min: 1, max: 50 }).withMessage('رقم العضوية مطلوب'),
    body('policyNumber').optional({ values: 'falsy' }).isString().trim().withMessage('رقم البوليصة غير صالح'),
    body('holderName').isString().trim().isLength({ min: 1, max: 120 }).withMessage('اسم حامل البوليصة مطلوب'),
    body('holderNationalId').optional({ values: 'falsy' }).isString().trim(),
    body('relationship').optional({ values: 'falsy' }).isIn(['self', 'spouse', 'child', 'parent', 'other']).withMessage('صلة القرابة غير صالحة'),
    body('effectiveFrom').isISO8601().withMessage('تاريخ البداية مطلوب'),
    body('effectiveTo').isISO8601().withMessage('تاريخ الانتهاء مطلوب'),
    body('coveragePercent').optional({ values: 'falsy' }).isFloat({ min: 0, max: 100 }),
    body('copay').optional({ values: 'falsy' }).isFloat({ min: 0 }),
    body('priority').optional({ values: 'falsy' }).isInt({ min: 1, max: 10 }),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.createPolicy(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/policies',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([
    query('patient').optional({ values: 'falsy' }).isMongoId(),
    query('insurer').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { patient, insurer, status } = req.query;
    const result = await insuranceService.listPolicies({
      patient: patient as string | undefined,
      insurer: insurer as string | undefined,
      status: status as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/policies/:id',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.getPolicy(req.params.id);
    res.json({ data: result });
  }
);

router.put(
  '/policies/:id',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE_POLICIES),
  validate([
    idParam,
    body('patient').optional({ values: 'falsy' }).isMongoId(),
    body('insurer').optional({ values: 'falsy' }).isMongoId(),
    body('plan').optional({ values: 'falsy' }).isMongoId(),
    body('memberNumber').optional({ values: 'falsy' }).isString().trim().isLength({ min: 1, max: 50 }),
    body('policyNumber').optional({ values: 'falsy' }).isString().trim(),
    body('holderName').optional({ values: 'falsy' }).isString().trim().isLength({ min: 1, max: 120 }),
    body('holderNationalId').optional({ values: 'falsy' }).isString().trim(),
    body('relationship').optional({ values: 'falsy' }).isIn(['self', 'spouse', 'child', 'parent', 'other']),
    body('effectiveFrom').optional({ values: 'falsy' }).isISO8601(),
    body('effectiveTo').optional({ values: 'falsy' }).isISO8601(),
    body('coveragePercent').optional({ values: 'falsy' }).isFloat({ min: 0, max: 100 }),
    body('copay').optional({ values: 'falsy' }).isFloat({ min: 0 }),
    body('priority').optional({ values: 'falsy' }).isInt({ min: 1, max: 10 }),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.updatePolicy(req.params.id, req.body);
    res.json({ data: result });
  }
);

router.get(
  '/policies/patient/:patientId',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([param('patientId').isMongoId().withMessage('معرف المريض غير صالح')]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.getPatientPolicies(req.params.patientId);
    res.json({ data: result });
  }
);

/* ==================== ELIGIBILITY ==================== */
router.post(
  '/eligibility',
  requirePermission(PERMISSIONS.INSURANCE_VERIFY_ELIGIBILITY),
  validate([
    body('patientId').isMongoId().withMessage('معرف المريض غير صالح'),
    body('policyId').isMongoId().withMessage('معرف البوليصة غير صالح'),
    body('status').optional({ values: 'falsy' }).isIn(['eligible', 'not_eligible', 'expired', 'unknown']).withMessage('حالة الأهلية غير صالحة'),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.checkEligibility(
      { ...req.body, checkedBy: (req as any).user.id },
      req as any
    );
    res.status(201).json({ data: result });
  }
);

router.get(
  '/eligibility',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([
    query('patient').optional({ values: 'falsy' }).isMongoId(),
    query('policy').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { patient, policy, status } = req.query;
    const result = await insuranceService.listEligibilities({
      patient: patient as string | undefined,
      policy: policy as string | undefined,
      status: status as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/eligibility/latest',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([
    query('patientId').isMongoId().withMessage('معرف المريض مطلوب'),
    query('policyId').isMongoId().withMessage('معرف البوليصة مطلوب'),
  ]),
  async (req: Request, res: Response) => {
    const { patientId, policyId } = req.query;
    const result = await insuranceService.getLatestEligibility(
      patientId as string,
      policyId as string
    );
    res.json({ data: result });
  }
);

/* ==================== CLAIMS ==================== */
router.post(
  '/claims',
  requirePermission(PERMISSIONS.INSURANCE_CREATE_CLAIM),
  validate([
    body('patientId').isMongoId().withMessage('معرف المريض غير صالح'),
    body('policyId').isMongoId().withMessage('معرف البوليصة غير صالح'),
    body('appointmentId').optional({ values: 'falsy' }).isMongoId(),
    body('visitId').optional({ values: 'falsy' }).isMongoId(),
    body('eligibilityId').optional({ values: 'falsy' }).isMongoId(),
    body('lines').isArray({ min: 1 }).withMessage('يجب أن يحتوي على بنود واحدة على الأقل'),
    body('lines.*.lineType').isString().trim().isLength({ min: 1 }).withMessage('نوع البند مطلوب'),
    body('lines.*.sourceRef').optional({ values: 'falsy' }).isString().trim(),
    body('lines.*.sourceModel').optional({ values: 'falsy' }).isString().trim(),
    body('lines.*.descriptionSnapshot').isString().trim().isLength({ min: 1 }).withMessage('وصف البند مطلوب'),
    body('lines.*.codeSnapshot').optional({ values: 'falsy' }).isString().trim(),
    body('lines.*.quantity').isInt({ min: 1 }).withMessage('الكمية يجب أن تكون عدد صحيح موجب').toInt(),
    body('lines.*.unitPrice').isFloat({ min: 0 }).withMessage('سعر الوحدة غير صالح').toFloat(),
    body('diagnosisCodes').optional({ values: 'falsy' }).isArray(),
    body('diagnosisCodes.*').optional({ values: 'falsy' }).isString().trim(),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.createClaim(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.patch(
  '/claims/:id/draft',
  requirePermission(PERMISSIONS.INSURANCE_CREATE_CLAIM),
  validate([
    idParam,
    body('lines').optional({ values: 'falsy' }).isArray({ min: 1 }),
    body('lines.*.lineType').optional({ values: 'falsy' }).isString().trim().isLength({ min: 1 }),
    body('lines.*.sourceRef').optional({ values: 'falsy' }).isString().trim(),
    body('lines.*.sourceModel').optional({ values: 'falsy' }).isString().trim(),
    body('lines.*.descriptionSnapshot').optional({ values: 'falsy' }).isString().trim().isLength({ min: 1 }),
    body('lines.*.codeSnapshot').optional({ values: 'falsy' }).isString().trim(),
    body('lines.*.quantity').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    body('lines.*.unitPrice').optional({ values: 'falsy' }).isFloat({ min: 0 }).toFloat(),
    body('diagnosisCodes').optional({ values: 'falsy' }).isArray(),
    body('diagnosisCodes.*').optional({ values: 'falsy' }).isString().trim(),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.updateClaimDraft(req.params.id, req.body, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/claims/:id/ready',
  requirePermission(PERMISSIONS.INSURANCE_CREATE_CLAIM),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.markClaimReady(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.post(
  '/claims/:id/submit',
  requirePermission(PERMISSIONS.INSURANCE_SUBMIT_CLAIM),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.submitClaim(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.post(
  '/claims/:id/decision',
  requirePermission(PERMISSIONS.INSURANCE_DECIDE_CLAIM),
  validate([
    idParam,
    body('decision').isIn(['approved', 'partially_approved', 'rejected']).withMessage('القرار غير صالح'),
    body('lines').optional({ values: 'falsy' }).isArray(),
    body('lines.*.lineId').optional({ values: 'falsy' }).isMongoId(),
    body('lines.*.approvedAmount').optional({ values: 'falsy' }).isFloat({ min: 0 }).toFloat(),
    body('lines.*.rejectedAmount').optional({ values: 'falsy' }).isFloat({ min: 0 }).toFloat(),
    body('lines.*.rejectionReason').optional({ values: 'falsy' }).isString().trim(),
    body('approvalReference').optional({ values: 'falsy' }).isString().trim(),
    body('notes').optional({ values: 'falsy' }).isString().trim(),
  ]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.decideClaim(req.params.id, req.body, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/claims/:id/cancel',
  requirePermission(PERMISSIONS.INSURANCE_CANCEL_CLAIM),
  validate([idParam, body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.cancelClaim(
      req.params.id,
      req.body.reason,
      req as any
    );
    res.json({ data: result });
  }
);

router.get(
  '/claims',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([
    query('patient').optional({ values: 'falsy' }).isMongoId(),
    query('policy').optional({ values: 'falsy' }).isMongoId(),
    query('insurer').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { patient, policy, insurer, status, from, to } = req.query;
    const result = await insuranceService.listClaims({
      patient: patient as string | undefined,
      policy: policy as string | undefined,
      insurer: insurer as string | undefined,
      status: status as string | undefined,
      from: from as string | undefined,
      to: to as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/claims/:id',
  requirePermission(PERMISSIONS.INSURANCE_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await insuranceService.getClaim(req.params.id);
    res.json({ data: result });
  }
);

/* ==================== REPORTS ==================== */
router.get(
  '/reports/summary',
  requirePermission(PERMISSIONS.INSURANCE_VIEW_FINANCIALS),
  validate([
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
    query('insurer').optional({ values: 'falsy' }).isMongoId(),
  ]),
  async (req: Request, res: Response) => {
    const { from, to, insurer } = req.query;
    const result = await insuranceService.getClaimSummary({
      from: from as string | undefined,
      to: to as string | undefined,
      insurer: insurer as string | undefined,
    });
    res.json({ data: result });
  }
);

router.get(
  '/reports/by-insurer',
  requirePermission(PERMISSIONS.INSURANCE_VIEW_FINANCIALS),
  validate([
    query('insurer').isMongoId().withMessage('معرف شركة التأمين مطلوب'),
    query('from').optional({ values: 'falsy' }).isISO8601(),
    query('to').optional({ values: 'falsy' }).isISO8601(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { insurer, from, to } = req.query;
    const result = await insuranceService.getClaimsByInsurer(insurer as string, {
      from: from as string | undefined,
      to: to as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result });
  }
);

/* ==================== PATIENT (own data) ==================== */
router.get(
  '/my-policies',
  requirePermission(PERMISSIONS.PORTAL_INSURANCE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await insuranceService.getMyPolicies((req as any).user.id);
      res.json({ data: result });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/my-claims',
  requirePermission(PERMISSIONS.PORTAL_INSURANCE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await insuranceService.getMyClaims((req as any).user.id, {
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json({ data: result.data, pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/my-claims/:id',
  requirePermission(PERMISSIONS.PORTAL_INSURANCE),
  validate([idParam]),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await insuranceService.getMyClaimDetail((req as any).user.id, req.params.id);
      res.json({ data: result });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
