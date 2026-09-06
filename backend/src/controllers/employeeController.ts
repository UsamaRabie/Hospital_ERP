import { Response, NextFunction } from 'express';
import type { AuthRequest } from '../types';
import { ActorContext } from '../services/hrDto';
import * as empSvc from '../services/hrEmployeeService';

/**
 * Phase 8: this controller is a thin HTTP adapter over hrEmployeeService.
 * All numbering, validation, status transitions and sanitization live in
 * the service layer; the legacy embedded-salary endpoints were removed
 * (payroll now flows through /api/hr/payroll).
 */
function actorOf(req: AuthRequest): ActorContext {
  return {
    id: req.user!.id,
    role: req.user!.role,
    permissions: req.user?.permissions ?? [],
  };
}

export const getEmployees = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await empSvc.listEmployees(
      actorOf(req),
      {
        search: req.query.search as string | undefined,
        status: req.query.status as string | undefined,
        department: req.query.department as string | undefined,
        branch: req.query.branch as string | undefined,
      },
      req.query as Record<string, unknown>
    );
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

export const createEmployee = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const employee = await empSvc.createEmployee(req, actorOf(req), req.body);
    res.status(201).json({ success: true, employee });
  } catch (error) {
    next(error);
  }
};

export const updateEmployee = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const employee = await empSvc.updateEmployee(req, actorOf(req), req.params.id, req.body);
    res.json({ success: true, employee });
  } catch (error) {
    next(error);
  }
};
