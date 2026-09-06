import { Response, NextFunction } from 'express';
import type { AuthRequest } from '../types';
import { ActorContext } from '../services/hrDto';
import * as ovtSvc from '../services/hrOvertimeService';
import * as advSvc from '../services/hrAdvanceService';
import * as setSvc from '../services/payrollSettingsService';
import * as adjSvc from '../services/payrollAdjustmentService';
import * as empSvc from '../services/hrEmployeeService';
import * as anSvc from '../services/hrAnalyticsService';

function actorOf(req: AuthRequest): ActorContext {
  return {
    id: req.user!.id,
    role: req.user!.role,
    permissions: req.user?.permissions ?? [],
  };
}

type H = (req: AuthRequest, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<unknown>): H =>
  async (req, res, next) => {
    try {
      const data = await fn(req, res);
      if (!res.writableEnded) res.json({ success: true, ...(data as object) });
    } catch (error) {
      next(error);
    }
  };

/* ==================== OVERTIME ==================== */

export const listOvertimeHandler = wrap(async (req) =>
  ovtSvc.listOvertime(
    actorOf(req),
    {
      employee: req.query.employeeId as string | undefined,
      status: req.query.status as string | undefined,
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

export const getOvertimeHandler = wrap(async (req) => ({
  overtime: await ovtSvc.getOvertime(actorOf(req), req.params.id),
}));

export const createOvertimeHandler = wrap(async (req) => ({
  overtime: await ovtSvc.createOvertime(req, actorOf(req), req.body),
}));

export const approveOvertimeHandler = wrap(async (req) => ({
  overtime: await ovtSvc.approveOvertime(req, actorOf(req), req.params.id),
}));

export const rejectOvertimeHandler = wrap(async (req) => ({
  overtime: await ovtSvc.rejectOvertime(req, actorOf(req), req.params.id, String(req.body.reason ?? '')),
}));

export const cancelOvertimeHandler = wrap(async (req) => ({
  overtime: await ovtSvc.cancelOvertime(req, actorOf(req), req.params.id, String(req.body.cancellationReason ?? '')),
}));

/* ==================== ADVANCES ==================== */

export const listAdvancesHandler = wrap(async (req) =>
  advSvc.listAdvances(
    actorOf(req),
    {
      employee: req.query.employeeId as string | undefined,
      status: req.query.status as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

export const createAdvanceHandler = wrap(async (req) => ({
  advance: await advSvc.createAdvance(req, actorOf(req), req.body),
}));

export const approveAdvanceHandler = wrap(async (req) => ({
  advance: await advSvc.approveAdvance(req, actorOf(req), req.params.id),
}));

export const rejectAdvanceHandler = wrap(async (req) => ({
  advance: await advSvc.rejectAdvance(req, actorOf(req), req.params.id, String(req.body.reason ?? '')),
}));

export const cancelAdvanceHandler = wrap(async (req) => ({
  advance: await advSvc.cancelAdvance(req, actorOf(req), req.params.id, String(req.body.cancellationReason ?? '')),
}));

/* ==================== PAYROLL SETTINGS ==================== */

export const getPayrollSettingsHandler = wrap(async () => ({
  settings: await setSvc.getPayrollSettings(),
}));

export const updatePayrollSettingsHandler = wrap(async (req) => ({
  settings: await setSvc.updatePayrollSettings(req, actorOf(req), req.body),
}));

/* ==================== PAYROLL ADJUSTMENTS ==================== */

export const listAdjustmentsHandler = wrap(async (req) =>
  adjSvc.listAdjustments(
    actorOf(req),
    {
      periodId: req.query.periodId as string | undefined,
      recordId: req.query.recordId as string | undefined,
      status: req.query.status as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

export const createAdjustmentHandler = wrap(async (req) => ({
  adjustment: await adjSvc.createAdjustment(req, actorOf(req), req.body),
}));

export const revertAdjustmentHandler = wrap(async (req) => ({
  adjustment: await adjSvc.revertAdjustment(req, actorOf(req), req.params.id, String(req.body.reason ?? '')),
}));

/* ==================== CONTRACT AMEND / RENEW ==================== */

export const amendContractHandler = wrap(async (req) => ({
  contract: await empSvc.amendContract(req, actorOf(req), req.params.id, req.body),
}));

export const renewContractHandler = wrap(async (req) => ({
  contract: await empSvc.renewContract(req, actorOf(req), req.params.id, req.body),
}));

/* ==================== HR ANALYTICS ==================== */

export const hrDashboardHandler = wrap(async (req) => ({
  dashboard: await anSvc.getHrDashboard({
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    branch: req.query.branch as string | undefined,
    department: req.query.department as string | undefined,
  }),
}));

export const workforceSummaryHandler = wrap(async (req) => ({
  analytics: await anSvc.workforceSummary({
    branch: req.query.branch as string | undefined,
    department: req.query.department as string | undefined,
  }),
}));

export const attendanceAnalyticsHandler = wrap(async (req) => ({
  analytics: await anSvc.attendanceAnalytics({
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    branch: req.query.branch as string | undefined,
    department: req.query.department as string | undefined,
  }),
}));

export const payrollAnalyticsHandler = wrap(async (req) => ({
  analytics: await anSvc.payrollAnalytics({
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    status: req.query.status as string | undefined,
  }),
}));
