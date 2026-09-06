import { Response, NextFunction } from 'express';
import type { AuthRequest } from '../types';
import { ActorContext } from '../services/hrDto';
import * as empSvc from '../services/hrEmployeeService';
import * as attSvc from '../services/hrAttendanceService';
import * as leaveSvc from '../services/hrLeaveService';
import * as paySvc from '../services/hrPayrollService';

/** Single place where the request becomes the HR actor context. */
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

/* ==================== EMPLOYEES ==================== */

export const listEmployeesHandler = wrap(async (req) =>
  empSvc.listEmployees(
    actorOf(req),
    {
      search: req.query.search as string | undefined,
      status: req.query.status as string | undefined,
      department: req.query.department as string | undefined,
      branch: req.query.branch as string | undefined,
      jobPosition: req.query.position as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

export const createEmployeeHandler = wrap(async (req) => ({
  employee: await empSvc.createEmployee(req, actorOf(req), req.body),
}));

export const getEmployeeDetailHandler = wrap(async (req) => ({
  employee: await empSvc.getEmployeeDetail(actorOf(req), req.params.id),
}));

export const updateEmployeeHandler = wrap(async (req) => ({
  employee: await empSvc.updateEmployee(req, actorOf(req), req.params.id, req.body),
}));

export const setEmployeeStatusHandler = wrap(async (req) => ({
  employee: await empSvc.setEmployeeStatus(req, actorOf(req), req.params.id, String(req.body.status ?? '')),
}));

/* ==================== POSITIONS ==================== */

export const listPositionsHandler = wrap(async (req) => ({
  positions: await empSvc.listPositions(req.query as Record<string, unknown>),
}));

export const createPositionHandler = wrap(async (req) => ({
  position: await empSvc.createPosition(actorOf(req), req.body),
}));

export const updatePositionHandler = wrap(async (req) => ({
  position: await empSvc.updatePosition(actorOf(req), req.params.id, req.body),
}));

export const setPositionStatusHandler = wrap(async (req) => ({
  position: await empSvc.setPositionStatus(actorOf(req), req.params.id, req.body.active === true),
}));

/* ==================== CONTRACTS ==================== */

export const listContractsHandler = wrap(async (req) =>
  empSvc.listContracts(
    actorOf(req),
    {
      employee: req.query.employeeId as string | undefined,
      status: req.query.status as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

export const getContractDetailHandler = wrap(async (req) => ({
  contract: await empSvc.getContractDetail(actorOf(req), req.params.id),
}));

export const createContractHandler = wrap(async (req) => ({
  contract: await empSvc.createContract(req, actorOf(req), req.body),
}));

export const activateContractHandler = wrap(async (req) => ({
  contract: await empSvc.activateContract(req, actorOf(req), req.params.id),
}));

export const terminateContractHandler = wrap(async (req) => ({
  contract: await empSvc.terminateContract(req, actorOf(req), req.params.id, String(req.body.reason ?? '')),
}));

/* ==================== SHIFTS & SCHEDULES ==================== */

export const listShiftsHandler = wrap(async (req) => ({
  shifts: await attSvc.listShifts(req.query as Record<string, unknown>),
}));

export const createShiftHandler = wrap(async (req) => ({
  shift: await attSvc.createShift(req.body),
}));

export const updateShiftHandler = wrap(async (req) => ({
  shift: await attSvc.updateShift(req.params.id, req.body),
}));

export const listSchedulesHandler = wrap(async (req) =>
  attSvc.listSchedules(
    {
      employee: req.query.employeeId as string | undefined,
      branch: req.query.branchId as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

export const createScheduleHandler = wrap(async (req) => ({
  schedule: await attSvc.createSchedule(req, actorOf(req), req.body),
}));

export const deleteScheduleHandler = wrap(async (req) => {
  await attSvc.deleteSchedule(req, req.params.id);
  return {};
});

/* ==================== HOLIDAYS ==================== */

export const listHolidaysHandler = wrap(async (req) => ({
  holidays: await attSvc.listHolidays(req.query as Record<string, unknown>),
}));

export const createHolidayHandler = wrap(async (req) => ({
  holiday: await attSvc.createHoliday(req, actorOf(req), req.body),
}));

export const updateHolidayHandler = wrap(async (req) => ({
  holiday: await attSvc.updateHoliday(req.params.id, req.body),
}));

export const deleteHolidayHandler = wrap(async (req) => {
  await attSvc.deleteHoliday(req.params.id);
  return {};
});

/* ==================== ATTENDANCE ==================== */

/** Self-service check-in/out: no target id → own employee profile. */
export const checkInMeHandler = wrap(async (req) => ({
  attendance: await attSvc.checkIn(req, actorOf(req)),
}));

export const checkOutMeHandler = wrap(async (req) => ({
  attendance: await attSvc.checkOut(req, actorOf(req)),
}));

export const checkInForHandler = wrap(async (req) => ({
  attendance: await attSvc.checkIn(req, actorOf(req), String(req.body.employeeId ?? '')),
}));

export const checkOutForHandler = wrap(async (req) => ({
  attendance: await attSvc.checkOut(req, actorOf(req), String(req.body.employeeId ?? '')),
}));

export const listAttendanceHandler = wrap(async (req) =>
  attSvc.listAttendance(
    actorOf(req),
    {
      employee: req.query.employeeId as string | undefined,
      branch: req.query.branchId as string | undefined,
      date: req.query.date as string | undefined,
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
      status: req.query.status as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

export const createManualAttendanceHandler = wrap(async (req) => ({
  attendance: await attSvc.createManualAttendance(req, actorOf(req), req.body),
}));

/* ==================== CORRECTIONS ==================== */

export const requestCorrectionHandler = wrap(async (req) => ({
  correction: await attSvc.requestCorrection(req, actorOf(req), req.params.id, req.body),
}));

export const decideCorrectionHandler = wrap(async (req) => ({
  correction: await attSvc.decideCorrection(
    req,
    actorOf(req),
    req.params.id,
    req.body.decision === 'approve' ? 'approve' : 'reject',
    String(req.body.reviewNotes ?? '')
  ),
}));

export const listCorrectionsHandler = wrap(async (req) =>
  attSvc.listCorrections(actorOf(req), { status: req.query.status as string | undefined }, req.query as Record<string, unknown>)
);

/* ==================== LEAVE ==================== */

export const listLeaveTypesHandler = wrap(async (req) => ({
  leaveTypes: await leaveSvc.listLeaveTypes(req.query as Record<string, unknown>),
}));

export const createLeaveTypeHandler = wrap(async (req) => ({
  leaveType: await leaveSvc.createLeaveType(req.body),
}));

export const updateLeaveTypeHandler = wrap(async (req) => ({
  leaveType: await leaveSvc.updateLeaveType(req.params.id, req.body),
}));

export const listBalancesHandler = wrap(async (req) =>
  leaveSvc.listLeaveBalances(actorOf(req), {
    employee: req.query.employeeId as string | undefined,
    year: req.query.year as string | undefined,
  })
);

export const allocateBalanceHandler = wrap(async (req) => ({
  balance: await leaveSvc.allocateBalance(req, actorOf(req), req.body),
}));

export const submitLeaveRequestHandler = wrap(async (req) => ({
  request: await leaveSvc.submitLeaveRequest(req, actorOf(req), req.body),
}));

export const approveLeaveRequestHandler = wrap(async (req) => ({
  request: await leaveSvc.approveLeaveRequest(req, actorOf(req), req.params.id),
}));

export const rejectLeaveRequestHandler = wrap(async (req) => ({
  request: await leaveSvc.rejectLeaveRequest(req, actorOf(req), req.params.id, String(req.body.rejectionReason ?? '')),
}));

export const cancelLeaveRequestHandler = wrap(async (req) => ({
  request: await leaveSvc.cancelLeaveRequest(req, actorOf(req), req.params.id, String(req.body.cancellationReason ?? '')),
}));

export const listLeaveRequestsHandler = wrap(async (req) =>
  leaveSvc.listLeaveRequests(
    actorOf(req),
    {
      employee: req.query.employeeId as string | undefined,
      status: req.query.status as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

/* Self-service variants reuse the same services — permission-less callers
   are hard-scoped to their own employee record inside the services. */
export const myAttendanceHandler = wrap(async (req) =>
  attSvc.listAttendance(
    actorOf(req),
    { date: req.query.date as string | undefined, from: req.query.from as string | undefined, to: req.query.to as string | undefined },
    req.query as Record<string, unknown>
  )
);

export const myBalancesHandler = wrap(async (req) =>
  leaveSvc.listLeaveBalances(actorOf(req), { year: req.query.year as string | undefined })
);

export const myLeaveRequestsHandler = wrap(async (req) =>
  leaveSvc.listLeaveRequests(
    actorOf(req),
    { status: req.query.status as string | undefined },
    req.query as Record<string, unknown>
  )
);

/* ==================== PAYROLL ==================== */

export const listPeriodsHandler = wrap(async (req) => paySvc.listPeriods(req.query as Record<string, unknown>));

export const createPeriodHandler = wrap(async (req) => ({
  period: await paySvc.createPeriod(req, actorOf(req), {
    from: String(req.body.from ?? ''),
    to: String(req.body.to ?? ''),
    notes: typeof req.body.notes === 'string' ? req.body.notes : undefined,
  }),
}));

export const calculatePeriodHandler = wrap(async (req) =>
  paySvc.calculatePeriod(req, actorOf(req), req.params.id)
);

export const approvePeriodHandler = wrap(async (req) => ({
  period: await paySvc.approvePeriod(req, actorOf(req), req.params.id),
}));

export const payPeriodHandler = wrap(async (req) => paySvc.payPeriod(req, actorOf(req), req.params.id));

export const closePeriodHandler = wrap(async (req) => ({
  period: await paySvc.closePeriod(req, actorOf(req), req.params.id),
}));

export const listPayrollRecordsHandler = wrap(async (req) =>
  paySvc.listPayrollRecords(
    actorOf(req),
    {
      employee: req.query.employeeId as string | undefined,
      period: req.query.periodId as string | undefined,
      status: req.query.status as string | undefined,
    },
    req.query as Record<string, unknown>
  )
);

export const getPayrollDetailHandler = wrap(async (req) => ({
  record: await paySvc.getPayrollDetail(actorOf(req), req.params.id),
}));

export const getPayslipHandler = wrap(async (req) => ({
  payslip: await paySvc.getPayslip(actorOf(req), req.params.id),
}));

/* ==================== REPORTS ==================== */

export const attendanceReportHandler = wrap(async (req) => ({
  report: await paySvc.attendanceReport(req.query as Record<string, unknown>),
}));

export const leaveReportHandler = wrap(async (req) => ({
  report: await paySvc.leaveReport(req.query as Record<string, unknown>),
}));

export const payrollReportHandler = wrap(async (req) => ({
  report: await paySvc.payrollReport(actorOf(req), req.query as Record<string, unknown>),
}));

export const postPeriodHandler = wrap(async (req) => ({
  posting: await paySvc.postPeriod(req, actorOf(req), req.params.id),
}));
