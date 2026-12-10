import { Router, Request, Response } from 'express';
import { protect, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../constants/permissions';
import * as analyticsService from '../services/analyticsService';

const router = Router();

router.use(protect);

function validateDateRange(startDate?: string, endDate?: string): void {
  if (startDate && isNaN(Date.parse(startDate))) throw new Error('Invalid startDate');
  if (endDate && isNaN(Date.parse(endDate))) throw new Error('Invalid endDate');
  if (startDate && endDate && new Date(startDate) > new Date(endDate)) throw new Error('startDate must be before endDate');
}

function parseQuery(req: Request) {
  const { startDate, endDate, branchId, departmentId, doctorId, limit } = req.query as Record<string, string>;
  validateDateRange(startDate, endDate);
  return {
    startDate,
    endDate,
    branchId,
    departmentId,
    doctorId,
    limit: limit ? parseInt(limit) : undefined,
  };
}

// ── Executive ──────────────────────────────────────────────────────────────────

router.get('/executive', requirePermission(PERMISSIONS.ANALYTICS_VIEW_EXECUTIVE), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getExecutiveDashboard(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/executive/kpis', requirePermission(PERMISSIONS.ANALYTICS_VIEW_EXECUTIVE), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getExecutiveDashboard(params);
    res.json({ success: true, data: { kpis: (result as any).kpis } });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/executive/trends', requirePermission(PERMISSIONS.ANALYTICS_VIEW_EXECUTIVE), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getExecutiveDashboard(params);
    res.json({ success: true, data: { trends: (result as any).trends } });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

// ── Clinical ───────────────────────────────────────────────────────────────────

router.get('/clinical', requirePermission(PERMISSIONS.ANALYTICS_VIEW_CLINICAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getClinicalOverview(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/patients', requirePermission(PERMISSIONS.ANALYTICS_VIEW_CLINICAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getPatientAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/appointments', requirePermission(PERMISSIONS.ANALYTICS_VIEW_CLINICAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getAppointmentAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/doctors', requirePermission(PERMISSIONS.ANALYTICS_VIEW_DOCTORS), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getDoctorPerformance(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/departments', requirePermission(PERMISSIONS.ANALYTICS_VIEW_OPERATIONS), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getDepartmentPerformance(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/branches', requirePermission(PERMISSIONS.ANALYTICS_VIEW_BRANCHES), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getBranchPerformance(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

// ── Financial ──────────────────────────────────────────────────────────────────

router.get('/financial', requirePermission(PERMISSIONS.ANALYTICS_VIEW_FINANCIAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getFinancialOverview(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/revenue', requirePermission(PERMISSIONS.ANALYTICS_VIEW_FINANCIAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getRevenueAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/collections', requirePermission(PERMISSIONS.ANALYTICS_VIEW_FINANCIAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getCollectionAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/expenses', requirePermission(PERMISSIONS.ANALYTICS_VIEW_FINANCIAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getExpenseAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/ar', requirePermission(PERMISSIONS.ANALYTICS_VIEW_FINANCIAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getAccountsReceivableAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/ap', requirePermission(PERMISSIONS.ANALYTICS_VIEW_FINANCIAL), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getAccountsPayableAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

// ── Insurance ──────────────────────────────────────────────────────────────────

router.get('/insurance', requirePermission(PERMISSIONS.ANALYTICS_VIEW_INSURANCE), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getInsuranceAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/insurance/companies', requirePermission(PERMISSIONS.ANALYTICS_VIEW_INSURANCE), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getInsuranceCompanyPerformance(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/insurance/claims', requirePermission(PERMISSIONS.ANALYTICS_VIEW_INSURANCE), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getClaimsAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

// ── Treasury ───────────────────────────────────────────────────────────────────

router.get('/treasury', requirePermission(PERMISSIONS.ANALYTICS_VIEW_TREASURY), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getTreasuryAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

// ── Inventory ──────────────────────────────────────────────────────────────────

router.get('/inventory', requirePermission(PERMISSIONS.ANALYTICS_VIEW_INVENTORY), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getInventoryAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/pharmacy', requirePermission(PERMISSIONS.ANALYTICS_VIEW_INVENTORY), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getPharmacyAnalytics(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/laboratory', requirePermission(PERMISSIONS.ANALYTICS_VIEW_OPERATIONS), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getDiagnosticDomainAnalytics('lab', params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/radiology', requirePermission(PERMISSIONS.ANALYTICS_VIEW_OPERATIONS), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getDiagnosticDomainAnalytics('radiology', params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

// ── Services ───────────────────────────────────────────────────────────────────

router.get('/services', requirePermission(PERMISSIONS.ANALYTICS_VIEW_OPERATIONS), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getServicePerformance(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/services/top', requirePermission(PERMISSIONS.ANALYTICS_VIEW_OPERATIONS), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getTopServices(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/doctors/top', requirePermission(PERMISSIONS.ANALYTICS_VIEW_DOCTORS), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getTopDoctors(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get('/departments/top', requirePermission(PERMISSIONS.ANALYTICS_VIEW_OPERATIONS), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getTopDepartments(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

// ── Comparison ─────────────────────────────────────────────────────────────────

router.get('/comparison', requirePermission(PERMISSIONS.ANALYTICS_VIEW_EXECUTIVE), async (req: Request, res: Response) => {
  try {
    const params = parseQuery(req);
    const result = await analyticsService.getDashboardComparison(params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

export default router;
