import mongoose from 'mongoose';
import Employee from '../models/Employee';
import PayrollPeriod from '../models/PayrollPeriod';
import PayrollRecord from '../models/PayrollRecord';
import AttendanceRecord from '../models/AttendanceRecord';
import LeaveRequest from '../models/LeaveRequest';
import OvertimeRequest from '../models/OvertimeRequest';
import EmployeeAdvance from '../models/EmployeeAdvance';

/* ============================================================
 * HR ANALYTICS (Phase 15)
 *
 * Read-only dashboard metrics built from single aggregation pipelines —
 * never N+1. Date filters are inclusive date-only bounds.
 * ============================================================ */

function dayBounds(from?: string, to?: string) {
  const gte = from ? new Date(`${from}T00:00:00.000Z`) : undefined;
  const lte = to ? new Date(`${to}T23:59:59.999Z`) : undefined;
  return { gte, lte };
}

export async function workforceSummary(filters: { branch?: string; department?: string }) {
  const match: Record<string, unknown> = {};
  if (filters.branch && mongoose.isValidObjectId(filters.branch)) match.branch = filters.branch;
  if (filters.department && mongoose.isValidObjectId(filters.department)) match.department = filters.department;

  const rows = await Employee.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$employmentStatus',
        count: { $sum: 1 },
      },
    },
  ]);
  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    byStatus[r._id ?? 'inactive'] = r.count;
    total += r.count;
  }
  const active = byStatus['active'] ?? 0;
  return {
    total,
    active,
    onLeave: byStatus['on_leave'] ?? 0,
    suspended: byStatus['suspended'] ?? 0,
    terminated: byStatus['terminated'] ?? 0,
    inactive: byStatus['inactive'] ?? 0,
    activeRate: total > 0 ? Math.round((active / total) * 1000) / 10 : 0,
  };
}

export async function attendanceAnalytics(filters: { from?: string; to?: string; branch?: string; department?: string }) {
  const { gte, lte } = dayBounds(filters.from, filters.to);
  const dateMatch: Record<string, unknown> = {};
  if (gte) dateMatch.$gte = gte;
  if (lte) dateMatch.$lte = lte;

  const match: Record<string, unknown> = {};
  if (Object.keys(dateMatch).length) match.attendanceDate = dateMatch;

  const rows = await AttendanceRecord.aggregate([
    { $match: match },
    { $group: { _id: '$attendanceStatus', count: { $sum: 1 } } },
  ]);
  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    byStatus[r._id ?? 'incomplete'] = r.count;
    total += r.count;
  }
  const present = byStatus['present'] ?? 0;
  return {
    total,
    present,
    late: byStatus['late'] ?? 0,
    absent: byStatus['absent'] ?? 0,
    halfDay: byStatus['half_day'] ?? 0,
    offHoliday: (byStatus['off_day'] ?? 0) + (byStatus['holiday'] ?? 0),
    presenceRate: total > 0 ? Math.round(((present + (byStatus['late'] ?? 0)) / total) * 1000) / 10 : 0,
  };
}

export async function leaveAnalytics(filters: { from?: string; to?: string }) {
  const { gte, lte } = dayBounds(filters.from, filters.to);
  const match: Record<string, unknown> = { status: 'approved' };
  if (gte) match.endDate = { $gte: gte };
  if (lte) match.startDate = { $lte: lte };

  const rows = await LeaveRequest.aggregate([
    { $match: match },
    { $group: { _id: '$paid', days: { $sum: '$requestedDays' }, requests: { $sum: 1 } } },
  ]);
  let paidDays = 0;
  let unpaidDays = 0;
  let totalRequests = 0;
  for (const r of rows) {
    if (r._id) paidDays += r.days;
    else unpaidDays += r.days;
    totalRequests += r.requests;
  }
  return { paidDays: Math.round(paidDays * 100) / 100, unpaidDays: Math.round(unpaidDays * 100) / 100, totalRequests };
}

export async function payrollAnalytics(filters: { from?: string; to?: string; status?: string }) {
  const match: Record<string, unknown> = {};
  if (filters.status && ['calculated', 'approved', 'paid', 'posted', 'closed'].includes(filters.status)) match.status = filters.status;
  const { gte, lte } = dayBounds(filters.from, filters.to);
  if (gte) match.from = { $gte: gte };
  if (lte) match.to = { $lte: lte };

  const periods = await PayrollPeriod.aggregate([
    { $match: match },
    { $group: { _id: null, periods: { $sum: 1 }, netTotal: { $sum: '$totals.netTotal' }, grossTotal: { $sum: '$totals.grossTotal' } } },
  ]);
  const p = periods[0];

  const payPeriods = await PayrollPeriod.find({ status: { $in: ['paid', 'posted', 'closed'] } }).select('_id').lean();
  const recordMatch: Record<string, unknown> = {};
  if (payPeriods.length) {
    const ids = payPeriods.map((x) => (x as { _id: mongoose.Types.ObjectId })._id);
    recordMatch.payrollPeriod = { $in: ids };
    recordMatch.status = 'paid';
  }
  const paidRecs = recordMatch.payrollPeriod
    ? await PayrollRecord.aggregate([
        { $match: recordMatch },
        { $group: { _id: null, paidNet: { $sum: '$netSalary' }, count: { $sum: 1 }, overtime: { $sum: '$overtimeAmount' }, advances: { $sum: '$advanceDeduction' } } },
      ])
    : [];
  const pr = paidRecs[0];

  return {
    periods: p?.periods ?? 0,
    netTotal: Math.round((p?.netTotal ?? 0) * 100) / 100,
    grossTotal: Math.round((p?.grossTotal ?? 0) * 100) / 100,
    paidNet: Math.round((pr?.paidNet ?? 0) * 100) / 100,
    paidRecords: pr?.count ?? 0,
    overtimePaid: Math.round((pr?.overtime ?? 0) * 100) / 100,
    advanceRecovered: Math.round((pr?.advances ?? 0) * 100) / 100,
  };
}

export async function overtimeAnalytics(filters: { from?: string; to?: string; status?: string }) {
  const { gte, lte } = dayBounds(filters.from, filters.to);
  const match: Record<string, unknown> = {};
  if (filters.status && ['pending', 'approved', 'rejected'].includes(filters.status)) match.status = filters.status;
  if (gte) match.date = { $gte: gte };
  if (lte) match.date = { ...(match.date as Record<string, unknown>), $lte: lte };

  const rows = await OvertimeRequest.aggregate([
    { $match: match },
    { $group: { _id: '$status', minutes: { $sum: '$requestedMinutes' }, requests: { $sum: 1 } } },
  ]);
  const byStatus: Record<string, { minutes: number; requests: number }> = {};
  let totalMinutes = 0;
  let totalRequests = 0;
  for (const r of rows) {
    byStatus[r._id ?? 'pending'] = { minutes: r.minutes, requests: r.requests };
    totalMinutes += r.minutes;
    totalRequests += r.requests;
  }
  return {
    totalMinutes,
    totalRequests,
    approvedMinutes: byStatus['approved']?.minutes ?? 0,
    pending: byStatus['pending']?.requests ?? 0,
    approved: byStatus['approved']?.requests ?? 0,
    rejected: byStatus['rejected']?.requests ?? 0,
  };
}

export async function advanceAnalytics(filters: { from?: string; to?: string }) {
  const { gte, lte } = dayBounds(filters.from, filters.to);
  const match: Record<string, unknown> = {};
  if (gte) match.createdAt = { $gte: gte };
  if (lte) match.createdAt = { ...(match.createdAt as Record<string, unknown>), $lte: lte };

  const rows = await EmployeeAdvance.aggregate([
    { $match: match },
    { $group: { _id: '$status', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  let totalApproved = 0;
  for (const r of rows) if (r._id === 'approved') totalApproved += r.amount;
  return {
    totalAmount: Math.round(rows.reduce((a, r) => a + r.amount, 0) * 100) / 100,
    approvedAmount: Math.round(totalApproved * 100) / 100,
    totalRequests: rows.reduce((a, r) => a + r.count, 0),
  };
}

export async function getHrDashboard(filters: { from?: string; to?: string; branch?: string; department?: string }) {
  const [workforce, attendance, leave, payroll, overtime, advances] = await Promise.all([
    workforceSummary({ branch: filters.branch, department: filters.department }),
    attendanceAnalytics(filters),
    leaveAnalytics(filters),
    payrollAnalytics(filters),
    overtimeAnalytics(filters),
    advanceAnalytics(filters),
  ]);
  return { workforce, attendance, leave, payroll, overtime, advances };
}
