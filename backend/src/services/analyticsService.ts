import mongoose from 'mongoose';
import Appointment from '../models/Appointment';
import Visit from '../models/Visit';
import Patient from '../models/Patient';
import Invoice from '../models/Invoice';
import Payment from '../models/Payment';
import InsuranceClaim from '../models/InsuranceClaim';
import InsurancePolicy from '../models/InsurancePolicy';
import FinancialTransaction from '../models/FinancialTransaction';
import Expense from '../models/Expense';
import SupplierSettlement from '../models/SupplierSettlement';
import CashMovement from '../models/CashMovement';
import CashDrawer from '../models/CashDrawer';
import CashierSession from '../models/CashierSession';
import InventoryItem from '../models/InventoryItem';
import StockBatch from '../models/StockBatch';
import StockMovement from '../models/StockMovement';
import DiagnosticOrder from '../models/DiagnosticOrder';
import Prescription from '../models/Prescription';
import Service from '../models/Service';
import Doctor from '../models/Doctor';
import Department from '../models/Department';
import Branch from '../models/Branch';

import * as accountingService from './accountingService';
import * as treasuryService from './treasuryService';
import * as expenseService from './expenseService';
import * as supplierSettlementService from './supplierSettlementService';
import * as insuranceService from './insuranceService';
import { round2 } from './billingMath';

/* ═══════════════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════════════ */

export interface AnalyticsParams {
  startDate?: string;
  endDate?: string;
  branchId?: string;
  departmentId?: string;
}

interface TrendPoint {
  date: string;
  value: number;
}

interface ComparisonEntry {
  current: number;
  previous: number;
  change: number | null;
}

interface PeriodRange {
  startDate: string;
  endDate: string;
}

/* ═══════════════════════════════════════════════════════════════
   INTERNAL TREND ENGINE HELPERS
   ═══════════════════════════════════════════════════════════════ */

/* A bare calendar date means the whole day. Comparing an end date against
   midnight dropped everything recorded during that day, so a report filtered to
   a single day came back empty. */
function parseDayBoundary(value: string, edge: 'start' | 'end'): Date {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return new Date(value);
  const [year, month, day] = [Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])];
  return edge === 'start'
    ? new Date(year, month, day, 0, 0, 0, 0)
    : new Date(year, month, day, 23, 59, 59, 999);
}

function buildDateRangeMatch(
  startDate?: string,
  endDate?: string,
  dateField = 'createdAt'
): Record<string, unknown> {
  if (!startDate && !endDate) return {};
  const range: Record<string, unknown> = {};
  if (startDate) range.$gte = parseDayBoundary(startDate, 'start');
  if (endDate) range.$lte = parseDayBoundary(endDate, 'end');
  return { [dateField]: range };
}

function buildPreviousPeriodMatch(
  startDate?: string,
  endDate?: string,
  _dateField = 'createdAt'
): { $gte: Date; $lt: Date } {
  const currentStart = startDate ? new Date(startDate) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const currentEnd = endDate ? new Date(endDate) : new Date();
  const durationMs = currentEnd.getTime() - currentStart.getTime();
  return {
    $gte: new Date(currentStart.getTime() - durationMs),
    $lt: currentStart,
  };
}

function calculatePercentageChange(current: number, previous: number): number | null {
  if (previous === 0 && current === 0) return 0;
  if (previous === 0) return null;
  const result = ((current - previous) / previous) * 100;
  if (!isFinite(result)) return null;
  return round2(result);
}

function defaultPeriod(): PeriodRange {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    startDate: start.toISOString(),
    endDate: now.toISOString(),
  };
}

function resolvePeriod(params: AnalyticsParams): PeriodRange {
  const d = defaultPeriod();
  return {
    startDate: params.startDate || d.startDate,
    endDate: params.endDate || d.endDate,
  };
}

/* ═══════════════════════════════════════════════════════════════
   EXECUTIVE DASHBOARD
   ═══════════════════════════════════════════════════════════════ */

export async function getExecutiveDashboard(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  kpis: {
    totalPatients: number;
    newPatients: number;
    totalAppointments: number;
    completedVisits: number;
    cancelledAppointments: number;
    noShowAppointments: number;
    grossRevenue: number;
    collectedAmount: number;
    outstandingReceivables: number;
    insuranceReceivable: number;
    totalExpenses: number;
    netIncome: number;
    insuranceClaimsTotal: number;
    approvedClaims: number;
    rejectedClaims: number;
    pendingClaims: number;
    inventoryValue: number;
    lowStockItems: number;
  };
  trends: {
    revenue: TrendPoint[];
    patients: TrendPoint[];
    appointments: TrendPoint[];
    expenses: TrendPoint[];
  };
  comparison: Record<string, ComparisonEntry>;
}> {
  const period = resolvePeriod(params);
  const matchDate = buildDateRangeMatch(period.startDate, period.endDate, 'date');
  const matchCreated = buildDateRangeMatch(period.startDate, period.endDate, 'createdAt');
  const matchVisitDate = buildDateRangeMatch(period.startDate, period.endDate, 'visitDate');

  const branchFilter: Record<string, unknown> = {};
  const deptFilter: Record<string, unknown> = {};
  if (params.branchId) {
    branchFilter.branch = new mongoose.Types.ObjectId(params.branchId);
  }
  if (params.departmentId) {
    deptFilter.department = new mongoose.Types.ObjectId(params.departmentId);
  }

  const [
    patientCounts,
    appointmentCounts,
    visitCounts,
    revenueResult,
    collectionsResult,
    arResult,
    insuranceArResult,
    expenseResult,
    claimCounts,
    inventoryResult,
    lowStockCount,
    dailyRevenue,
    dailyPatients,
    dailyAppointments,
    dailyExpenses,
  ] = await Promise.all([
    Patient.aggregate([
      { $match: { ...matchCreated, ...branchFilter } },
      { $group: { _id: null, total: { $sum: 1 } } },
    ]),
    Appointment.aggregate([
      { $match: { ...matchDate, ...branchFilter, ...deptFilter } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
    Visit.aggregate([
      { $match: { ...matchVisitDate, ...deptFilter } },
      { $group: { _id: null, total: { $sum: 1 } } },
    ]),
    Invoice.aggregate([
      { $match: { ...matchCreated, status: { $ne: 'draft' } } },
      {
        $group: {
          _id: null,
          grossRevenue: { $sum: '$total' },
          collectedAmount: { $sum: '$amountPaid' },
          outstanding: { $sum: '$balance' },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'receivedAt'), status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Invoice.aggregate([
      { $match: { status: { $in: ['issued', 'partially_paid'] } } },
      { $group: { _id: null, total: { $sum: '$balance' } } },
    ]),
    InsuranceClaim.aggregate([
      { $match: { status: { $in: ['approved', 'partially_approved'] } } },
      { $group: { _id: null, total: { $sum: '$totals.insurerResponsibility' } } },
    ]),
    Expense.aggregate([
      { $match: { ...matchCreated, status: { $in: ['approved', 'paid'] }, ...branchFilter } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    InsuranceClaim.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'claimDate') } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    StockBatch.aggregate([
      { $match: { status: 'active' } },
      {
        $group: {
          _id: null,
          totalValue: { $sum: { $multiply: ['$availableQuantity', '$unitCost'] } },
        },
      },
    ]),
    InventoryItem.countDocuments({ isActive: true, $expr: { $lte: ['$reorderLevel', 0] } }),
    Invoice.aggregate([
      { $match: { ...matchCreated, status: { $ne: 'draft' } } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
          },
          revenue: { $sum: '$total' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Patient.aggregate([
      { $match: { ...matchCreated, ...branchFilter } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Appointment.aggregate([
      { $match: { ...matchDate, ...branchFilter, ...deptFilter } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Expense.aggregate([
      { $match: { ...matchCreated, status: { $in: ['approved', 'paid'] }, ...branchFilter } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          total: { $sum: '$totalAmount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const apptStatusMap: Record<string, number> = {};
  for (const a of appointmentCounts) apptStatusMap[a._id] = a.count;

  const claimStatusMap: Record<string, number> = {};
  for (const c of claimCounts) claimStatusMap[c._id] = c.count;

  const totalAppointments = Object.values(apptStatusMap).reduce((s, v) => s + v, 0);
  const grossRevenue = revenueResult[0]?.grossRevenue || 0;
  const collectedAmount = collectionsResult[0]?.total || 0;
  const totalExpenses = expenseResult[0]?.total || 0;
  const netIncome = round2(grossRevenue - totalExpenses);

  const kpis = {
    totalPatients: patientCounts[0]?.total || 0,
    newPatients: patientCounts[0]?.total || 0,
    totalAppointments,
    completedVisits: visitCounts[0]?.total || 0,
    cancelledAppointments: apptStatusMap['cancelled'] || 0,
    noShowAppointments: apptStatusMap['no_show'] || 0,
    grossRevenue: round2(grossRevenue),
    collectedAmount: round2(collectedAmount),
    outstandingReceivables: round2(arResult[0]?.total || 0),
    insuranceReceivable: round2(insuranceArResult[0]?.total || 0),
    totalExpenses: round2(totalExpenses),
    netIncome,
    insuranceClaimsTotal: Object.values(claimStatusMap).reduce((s, v) => s + v, 0),
    approvedClaims: claimStatusMap['approved'] || 0,
    rejectedClaims: claimStatusMap['rejected'] || 0,
    pendingClaims: (claimStatusMap['submitted'] || 0) + (claimStatusMap['ready'] || 0),
    inventoryValue: round2(inventoryResult[0]?.totalValue || 0),
    lowStockItems: lowStockCount,
  };

  const trends = {
    revenue: dailyRevenue.map((r: any) => ({ date: r._id, value: round2(r.revenue) })),
    patients: dailyPatients.map((p: any) => ({ date: p._id, value: p.count })),
    appointments: dailyAppointments.map((a: any) => ({ date: a._id, value: a.count })),
    expenses: dailyExpenses.map((e: any) => ({ date: e._id, value: round2(e.total) })),
  };

  const prevMatch = buildPreviousPeriodMatch(period.startDate, period.endDate, 'date');
  const prevMatchCreated = buildPreviousPeriodMatch(period.startDate, period.endDate, 'createdAt');

  const [prevRevenue, prevExpenses, prevPatients, prevAppointments] = await Promise.all([
    Invoice.aggregate([
      { $match: { createdAt: prevMatchCreated, status: { $ne: 'draft' } } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]),
    Expense.aggregate([
      { $match: { createdAt: prevMatchCreated, status: { $in: ['approved', 'paid'] } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    Patient.countDocuments({ createdAt: prevMatchCreated }),
    Appointment.countDocuments({ date: prevMatch }),
  ]);

  const comparison: Record<string, ComparisonEntry> = {
    revenue: {
      current: kpis.grossRevenue,
      previous: round2(prevRevenue[0]?.total || 0),
      change: calculatePercentageChange(kpis.grossRevenue, round2(prevRevenue[0]?.total || 0)),
    },
    expenses: {
      current: kpis.totalExpenses,
      previous: round2(prevExpenses[0]?.total || 0),
      change: calculatePercentageChange(kpis.totalExpenses, round2(prevExpenses[0]?.total || 0)),
    },
    patients: {
      current: kpis.totalPatients,
      previous: prevPatients,
      change: calculatePercentageChange(kpis.totalPatients, prevPatients),
    },
    appointments: {
      current: kpis.totalAppointments,
      previous: prevAppointments,
      change: calculatePercentageChange(kpis.totalAppointments, prevAppointments),
    },
  };

  return { period, kpis, trends, comparison };
}

/* ═══════════════════════════════════════════════════════════════
   CLINICAL OVERVIEW
   ═══════════════════════════════════════════════════════════════ */

export async function getClinicalOverview(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  kpis: {
    totalAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    noShowAppointments: number;
    totalVisits: number;
    visitsBySpecialty: Array<{ specialty: string; count: number }>;
    visitsByDepartment: Array<{ department: mongoose.Types.ObjectId; count: number }>;
    visitsByDoctor: Array<{ doctor: mongoose.Types.ObjectId; count: number }>;
    averageAppointmentsPerDay: number;
    averageVisitsPerDay: number;
    appointmentCompletionRate: number;
    cancellationRate: number;
    noShowRate: number;
  };
}> {
  const period = resolvePeriod(params);
  const matchDate = buildDateRangeMatch(period.startDate, period.endDate, 'date');
  const matchVisitDate = buildDateRangeMatch(period.startDate, period.endDate, 'visitDate');

  const branchFilter: Record<string, unknown> = {};
  const deptFilter: Record<string, unknown> = {};
  if (params.branchId) branchFilter.branch = new mongoose.Types.ObjectId(params.branchId);
  if (params.departmentId) deptFilter.department = new mongoose.Types.ObjectId(params.departmentId);

  const [statusCounts, totalVisits, visitsBySpecialty, visitsByDepartment, visitsByDoctor] =
    await Promise.all([
      Appointment.aggregate([
        { $match: { ...matchDate, ...branchFilter, ...deptFilter } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Visit.countDocuments({ ...matchVisitDate, ...deptFilter }),
      Visit.aggregate([
        { $match: matchVisitDate },
        { $lookup: { from: 'doctors', localField: 'doctor', foreignField: '_id', as: 'doctorDoc' } },
        { $unwind: { path: '$doctorDoc', preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: '$doctorDoc.specialty',
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]),
      Visit.aggregate([
        { $match: matchVisitDate },
        { $lookup: { from: 'appointments', localField: 'appointment', foreignField: '_id', as: 'apptDoc' } },
        { $unwind: { path: '$apptDoc', preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: '$apptDoc.department',
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]),
      Visit.aggregate([
        { $match: matchVisitDate },
        { $group: { _id: '$doctor', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
    ]);

  const statusMap: Record<string, number> = {};
  for (const s of statusCounts) statusMap[s._id] = s.count;
  const totalAppointments = Object.values(statusMap).reduce((s, v) => s + v, 0);
  const completed = statusMap['completed'] || 0;

  const startMs = new Date(period.startDate).getTime();
  const endMs = new Date(period.endDate).getTime();
  const daySpan = Math.max(1, Math.ceil((endMs - startMs) / 86400000));

  const kpis = {
    totalAppointments,
    completedAppointments: completed,
    cancelledAppointments: statusMap['cancelled'] || 0,
    noShowAppointments: statusMap['no_show'] || 0,
    totalVisits,
    visitsBySpecialty: visitsBySpecialty.map((v: any) => ({ specialty: v._id || 'Unknown', count: v.count })),
    visitsByDepartment: await withDepartmentNames(visitsByDepartment.map((v: any) => ({ department: v._id, count: v.count }))),
    visitsByDoctor: await withDoctorNames(visitsByDoctor.map((v: any) => ({ doctor: v._id, count: v.count }))),
    averageAppointmentsPerDay: round2(totalAppointments / daySpan),
    averageVisitsPerDay: round2(totalVisits / daySpan),
    appointmentCompletionRate: totalAppointments > 0 ? round2((completed / totalAppointments) * 100) : 0,
    cancellationRate: totalAppointments > 0 ? round2(((statusMap['cancelled'] || 0) / totalAppointments) * 100) : 0,
    noShowRate: totalAppointments > 0 ? round2(((statusMap['no_show'] || 0) / totalAppointments) * 100) : 0,
  };

  return { period, kpis };
}

/* ═══════════════════════════════════════════════════════════════
   PATIENT ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getPatientAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  kpis: {
    totalPatients: number;
    newPatients: number;
    returningPatients: number;
    patientsByBranch: Array<{ branch: mongoose.Types.ObjectId; count: number }>;
    patientsByDepartment: Array<{ department: mongoose.Types.ObjectId; count: number }>;
    dailyTrend: TrendPoint[];
  };
}> {
  const period = resolvePeriod(params);
  const matchCreated = buildDateRangeMatch(period.startDate, period.endDate, 'createdAt');

  const branchFilter: Record<string, unknown> = {};
  if (params.branchId) branchFilter.branch = new mongoose.Types.ObjectId(params.branchId);

  const [totalAgg, newPatients, patientsByBranch, patientsByDepartment, dailyTrend] = await Promise.all([
    Patient.aggregate([
      { $match: branchFilter },
      { $group: { _id: null, total: { $sum: 1 } } },
    ]),
    Patient.aggregate([
      { $match: { ...matchCreated, ...branchFilter } },
      { $group: { _id: null, total: { $sum: 1 } } },
    ]),
    Appointment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'date') } },
      { $group: { _id: '$branch', count: { $addToSet: '$patient' } } },
      { $project: { _id: 1, count: { $size: '$count' } } },
      { $sort: { count: -1 } },
    ]),
    Appointment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'date') } },
      { $group: { _id: '$department', patientSet: { $addToSet: '$patient' } } },
      { $project: { _id: 1, count: { $size: '$patientSet' } } },
      { $sort: { count: -1 } },
    ]),
    Patient.aggregate([
      { $match: { ...matchCreated, ...branchFilter } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const totalPatients = totalAgg[0]?.total || 0;
  const newCount = newPatients[0]?.total || 0;

  return {
    period,
    kpis: {
      totalPatients,
      newPatients: newCount,
      returningPatients: Math.max(0, totalPatients - newCount),
      patientsByBranch: patientsByBranch.map((p: any) => ({ branch: p._id, count: p.count })),
      patientsByDepartment: patientsByDepartment.map((p: any) => ({ department: p._id, count: p.count })),
      dailyTrend: dailyTrend.map((d: any) => ({ date: d._id, value: d.count })),
    },
  };
}

/* The appointment chart labels its bars with the name the API returns; without
   these the bar for each doctor reads as an ObjectId. */
async function withDoctorNames<T extends { doctor?: any }>(rows: T[]): Promise<Array<T & { name: string }>> {
  const ids = rows.map((r) => r.doctor).filter(Boolean);
  if (!ids.length) return rows.map((r) => ({ ...r, name: '' }));
  const docs = await Doctor.find({ _id: { $in: ids } })
    .select('user')
    .populate('user', 'name')
    .lean();
  const names = new Map(docs.map((d: any) => [String(d._id), d.user?.name || '']));
  return rows.map((r) => ({ ...r, name: names.get(String(r.doctor)) || '' }));
}

async function withDepartmentNames<T extends { department?: any }>(rows: T[]): Promise<Array<T & { name: string }>> {
  const ids = rows.map((r) => r.department).filter(Boolean);
  if (!ids.length) return rows.map((r) => ({ ...r, name: '' }));
  const docs = await Department.find({ _id: { $in: ids } }).select('name').lean();
  const names = new Map(docs.map((d: any) => [String(d._id), d.name]));
  return rows.map((r) => ({ ...r, name: names.get(String(r.department)) || '' }));
}

/* ═══════════════════════════════════════════════════════════════
   APPOINTMENT ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getAppointmentAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  kpis: {
    total: number;
    completed: number;
    pending: number;
    cancelled: number;
    rejected: number;
    noShow: number;
    completionPercentage: number;
    cancellationPercentage: number;
    byDoctor: Array<{ doctor: mongoose.Types.ObjectId; total: number; completed: number }>;
    byDepartment: Array<{ department: mongoose.Types.ObjectId; total: number; completed: number }>;
    byBranch: Array<{ branch: mongoose.Types.ObjectId; total: number; completed: number }>;
    byService: Array<{ service: string; count: number }>;
    dailyTrend: TrendPoint[];
  };
}> {
  const period = resolvePeriod(params);
  const matchDate = buildDateRangeMatch(period.startDate, period.endDate, 'date');

  const branchFilter: Record<string, unknown> = {};
  const deptFilter: Record<string, unknown> = {};
  if (params.branchId) branchFilter.branch = new mongoose.Types.ObjectId(params.branchId);
  if (params.departmentId) deptFilter.department = new mongoose.Types.ObjectId(params.departmentId);

  const combinedFilter = { ...matchDate, ...branchFilter, ...deptFilter };

  const [statusCounts, byDoctor, byDepartment, byBranch, dailyTrend] = await Promise.all([
    Appointment.aggregate([
      { $match: combinedFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Appointment.aggregate([
      { $match: combinedFilter },
      {
        $group: {
          _id: '$doctor',
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
      { $sort: { total: -1 } },
      { $limit: 50 },
    ]),
    Appointment.aggregate([
      { $match: combinedFilter },
      {
        $group: {
          _id: '$department',
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
      { $sort: { total: -1 } },
    ]),
    Appointment.aggregate([
      { $match: matchDate },
      {
        $group: {
          _id: '$branch',
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
      { $sort: { total: -1 } },
    ]),
    Appointment.aggregate([
      { $match: combinedFilter },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const statusMap: Record<string, number> = {};
  for (const s of statusCounts) statusMap[s._id] = s.count;
  const total = Object.values(statusMap).reduce((s, v) => s + v, 0);
  const completed = statusMap['completed'] || 0;

  return {
    period,
    kpis: {
      total,
      completed,
      pending: (statusMap['pending'] || 0) + (statusMap['confirmed'] || 0),
      cancelled: statusMap['cancelled'] || 0,
      rejected: statusMap['rejected'] || 0,
      noShow: statusMap['no_show'] || 0,
      completionPercentage: total > 0 ? round2((completed / total) * 100) : 0,
      cancellationPercentage: total > 0 ? round2(((statusMap['cancelled'] || 0) / total) * 100) : 0,
      byDoctor: await withDoctorNames(byDoctor.map((d: any) => ({ doctor: d._id, total: d.total, completed: d.completed }))),
      byDepartment: await withDepartmentNames(byDepartment.map((d: any) => ({ department: d._id, total: d.total, completed: d.completed }))),
      byBranch: byBranch.map((b: any) => ({ branch: b._id, total: b.total, completed: b.completed })),
      byService: [],
      dailyTrend: dailyTrend.map((d: any) => ({ date: d._id, value: d.count })),
    },
  };
}

/* ═══════════════════════════════════════════════════════════════
   DOCTOR PERFORMANCE
   ═══════════════════════════════════════════════════════════════ */

export async function getDoctorPerformance(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  data: Array<{
    doctor: mongoose.Types.ObjectId;
    department: mongoose.Types.ObjectId | null;
    specialty: string;
    appointments: number;
    completedVisits: number;
    cancellations: number;
    noShows: number;
    patientsServed: number;
    revenue?: number;
  }>;
}> {
  const period = resolvePeriod(params);
  const matchDate = buildDateRangeMatch(period.startDate, period.endDate, 'date');
  const matchVisitDate = buildDateRangeMatch(period.startDate, period.endDate, 'visitDate');

  const branchFilter: Record<string, unknown> = {};
  if (params.branchId) branchFilter.branch = new mongoose.Types.ObjectId(params.branchId);

  const [apptAgg, visitAgg, revenueAgg] = await Promise.all([
    Appointment.aggregate([
      { $match: { ...matchDate, ...branchFilter } },
      {
        $group: {
          _id: '$doctor',
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          noShow: { $sum: { $cond: [{ $eq: ['$status', 'no_show'] }, 1, 0] } },
          patients: { $addToSet: '$patient' },
        },
      },
      {
        $project: {
          total: 1,
          completed: 1,
          cancelled: 1,
          noShow: 1,
          patientsServed: { $size: '$patients' },
        },
      },
      { $sort: { total: -1 } },
    ]),
    Visit.aggregate([
      { $match: { ...matchVisitDate } },
      { $group: { _id: '$doctor', count: { $sum: 1 } } },
    ]),
    FinancialTransaction.aggregate([
      {
        $match: {
          ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'),
          type: 'revenue',
          doctor: { $exists: true, $ne: null },
        },
      },
      { $group: { _id: '$doctor', revenue: { $sum: '$amount' } } },
    ]),
  ]);

  const visitMap: Record<string, number> = {};
  for (const v of visitAgg) visitMap[String(v._id)] = v.count;

  const revenueMap: Record<string, number> = {};
  for (const r of revenueAgg) revenueMap[String(r._id)] = r.revenue;

  const doctorIds = apptAgg.map((a: any) => a._id);
  const doctorDocs = doctorIds.length > 0
    ? await Doctor.find({ _id: { $in: doctorIds } })
        .select('specialty department specialtyRef user')
        .populate('user', 'name')
        .populate('department', 'name')
        .lean()
    : [];

  const doctorMap: Record<string, any> = {};
  for (const d of doctorDocs) doctorMap[String(d._id)] = d;

  return {
    period,
    data: apptAgg.map((a: any) => {
      const doc = doctorMap[String(a._id)];
      return {
        doctor: a._id,
        name: (doc?.user as { name?: string } | undefined)?.name || '',
        department: doc?.department?._id || doc?.department || null,
        departmentName: (doc?.department as { name?: string } | undefined)?.name || '',
        specialty: doc?.specialty || '',
        appointments: a.total,
        completedVisits: visitMap[String(a._id)] || 0,
        cancellations: a.cancelled,
        noShows: a.noShow,
        patientsServed: a.patientsServed,
        revenue: round2(revenueMap[String(a._id)] || 0),
      };
    }),
  };
}

/* ═══════════════════════════════════════════════════════════════
   DEPARTMENT PERFORMANCE
   ═══════════════════════════════════════════════════════════════ */

export async function getDepartmentPerformance(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  data: Array<{
    department: mongoose.Types.ObjectId;
    branch: mongoose.Types.ObjectId | null;
    appointments: number;
    visits: number;
    patients: number;
    services: number;
    revenue?: number;
  }>;
}> {
  const period = resolvePeriod(params);
  const matchDate = buildDateRangeMatch(period.startDate, period.endDate, 'date');
  const matchVisitDate = buildDateRangeMatch(period.startDate, period.endDate, 'visitDate');

  const branchFilter: Record<string, unknown> = {};
  if (params.branchId) branchFilter.branch = new mongoose.Types.ObjectId(params.branchId);

  const [apptAgg, visitAgg, revenueAgg] = await Promise.all([
    Appointment.aggregate([
      { $match: { ...matchDate, department: { $exists: true, $ne: null }, ...branchFilter } },
      {
        $group: {
          _id: '$department',
          appointments: { $sum: 1 },
          patients: { $addToSet: '$patient' },
        },
      },
      { $project: { appointments: 1, patients: { $size: '$patients' } } },
    ]),
    Visit.aggregate([
      { $match: matchVisitDate },
      { $lookup: { from: 'appointments', localField: 'appointment', foreignField: '_id', as: 'apptDoc' } },
      { $unwind: { path: '$apptDoc', preserveNullAndEmptyArrays: true } },
      { $match: { 'apptDoc.department': { $exists: true, $ne: null } } },
      {
        $group: {
          _id: '$apptDoc.department',
          visits: { $sum: 1 },
          serviceCount: { $sum: { $size: { $ifNull: ['$performedServices', []] } } },
        },
      },
    ]),
    FinancialTransaction.aggregate([
      {
        $match: {
          ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'),
          type: 'revenue',
          department: { $exists: true, $ne: null },
        },
      },
      { $group: { _id: '$department', revenue: { $sum: '$amount' } } },
    ]),
  ]);

  const visitMap: Record<string, any> = {};
  for (const v of visitAgg) visitMap[String(v._id)] = v;

  const revenueMap: Record<string, number> = {};
  for (const r of revenueAgg) revenueMap[String(r._id)] = r.revenue;

  const deptIds = apptAgg.map((a: any) => a._id);
  const deptDocs = deptIds.length > 0
    ? await Department.find({ _id: { $in: deptIds } }).select('name branch').lean()
    : [];

  const deptMap: Record<string, any> = {};
  for (const d of deptDocs) deptMap[String(d._id)] = d;

  /* The table shows the branch by name, not by id. */
  const branchIds = deptDocs.map((d: any) => d.branch).filter(Boolean);
  const branchNameById = new Map<string, string>();
  if (branchIds.length) {
    const branchDocs = await Branch.find({ _id: { $in: branchIds } }).select('name').lean();
    branchDocs.forEach((b: any) => branchNameById.set(String(b._id), b.name));
  }

  return {
    period,
    data: apptAgg.map((a: any) => {
      const dept = deptMap[String(a._id)];
      const v = visitMap[String(a._id)];
      return {
        department: a._id,
        name: dept?.name || '',
        branch: dept?.branch || null,
        branchName: dept?.branch ? branchNameById.get(String(dept.branch)) || '' : '',
        appointments: a.appointments,
        visits: v?.visits || 0,
        patients: a.patients,
        services: v?.serviceCount || 0,
        revenue: round2(revenueMap[String(a._id)] || 0),
      };
    }),
  };
}

/* ═══════════════════════════════════════════════════════════════
   BRANCH PERFORMANCE
   ═══════════════════════════════════════════════════════════════ */

export async function getBranchPerformance(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  data: Array<{
    branch: mongoose.Types.ObjectId;
    patients: number;
    appointments: number;
    visits: number;
    revenue: number;
    collections: number;
    expenses: number;
    netIncome: number;
    claims: number;
  }>;
}> {
  const period = resolvePeriod(params);

  const [apptAgg, patientAgg, visitAgg, revenueAgg, collectionAgg, expenseAgg, claimAgg] = await Promise.all([
    Appointment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'date') } },
      { $group: { _id: '$branch', count: { $sum: 1 }, patients: { $addToSet: '$patient' } } },
      { $project: { count: 1, patients: { $size: '$patients' } } },
    ]),
    Appointment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'date') } },
      { $group: { _id: '$branch', patients: { $addToSet: '$patient' } } },
      { $project: { patients: { $size: '$patients' } } },
    ]),
    Visit.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'visitDate') },
      { $lookup: { from: 'appointments', localField: 'appointment', foreignField: '_id', as: 'apptDoc' } },
      { $unwind: { path: '$apptDoc', preserveNullAndEmptyArrays: true } },
      { $group: { _id: '$apptDoc.branch', count: { $sum: 1 } } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue' } },
      { $group: { _id: '$branch', revenue: { $sum: '$amount' } } },
    ]),
    Payment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'receivedAt'), status: 'completed' } },
      {
        $lookup: { from: 'invoices', localField: 'invoice', foreignField: '_id', as: 'invoiceDoc' },
      },
      { $unwind: { path: '$invoiceDoc', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'appointments',
          localField: 'invoiceDoc.appointment',
          foreignField: '_id',
          as: 'apptDoc',
        },
      },
      { $unwind: { path: '$apptDoc', preserveNullAndEmptyArrays: true } },
      { $group: { _id: '$apptDoc.branch', total: { $sum: '$amount' } } },
    ]),
    Expense.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $in: ['approved', 'paid'] } } },
      { $group: { _id: '$branch', total: { $sum: '$totalAmount' } } },
    ]),
    InsuranceClaim.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'claimDate') },
      { $group: { _id: null, count: { $sum: 1 } } },
    ]),
  ]);

  const branchMap: Record<string, any> = {};

  for (const a of apptAgg) {
    const key = String(a._id || 'none');
    if (!branchMap[key]) branchMap[key] = { branch: a._id, patients: 0, appointments: 0, visits: 0, revenue: 0, collections: 0, expenses: 0, netIncome: 0, claims: 0 };
    branchMap[key].appointments = a.count;
  }

  for (const p of patientAgg) {
    const key = String(p._id || 'none');
    if (!branchMap[key]) branchMap[key] = { branch: p._id, patients: 0, appointments: 0, visits: 0, revenue: 0, collections: 0, expenses: 0, netIncome: 0, claims: 0 };
    branchMap[key].patients = p.patients;
  }

  for (const v of visitAgg) {
    const key = String(v._id || 'none');
    if (!branchMap[key]) branchMap[key] = { branch: v._id, patients: 0, appointments: 0, visits: 0, revenue: 0, collections: 0, expenses: 0, netIncome: 0, claims: 0 };
    branchMap[key].visits = v.count;
  }

  for (const r of revenueAgg) {
    const key = String(r._id || 'none');
    if (!branchMap[key]) branchMap[key] = { branch: r._id, patients: 0, appointments: 0, visits: 0, revenue: 0, collections: 0, expenses: 0, netIncome: 0, claims: 0 };
    branchMap[key].revenue = r.revenue;
  }

  for (const c of collectionAgg) {
    const key = String(c._id || 'none');
    if (!branchMap[key]) branchMap[key] = { branch: c._id, patients: 0, appointments: 0, visits: 0, revenue: 0, collections: 0, expenses: 0, netIncome: 0, claims: 0 };
    branchMap[key].collections = c.total;
  }

  for (const e of expenseAgg) {
    const key = String(e._id || 'none');
    if (!branchMap[key]) branchMap[key] = { branch: e._id, patients: 0, appointments: 0, visits: 0, revenue: 0, collections: 0, expenses: 0, netIncome: 0, claims: 0 };
    branchMap[key].expenses = e.total;
  }

  const totalClaims = claimAgg[0]?.count || 0;
  const data = Object.values(branchMap).map((b: any) => {
    b.revenue = round2(b.revenue);
    b.collections = round2(b.collections);
    b.expenses = round2(b.expenses);
    b.netIncome = round2(b.revenue - b.expenses);
    b.claims = totalClaims;
    return b;
  });

  data.sort((a, b) => b.revenue - a.revenue);

  /* The rows carry the branch id; the table shows the name. */
  const branchIds = data.map((row: any) => row.branch).filter(Boolean);
  data.forEach((row: any) => {
    row.name = '';
  });
  if (branchIds.length) {
    const branchDocs = await Branch.find({ _id: { $in: branchIds } }).select('name').lean();
    const nameById = new Map(branchDocs.map((b: any) => [String(b._id), b.name]));
    data.forEach((row: any) => {
      row.name = nameById.get(String(row.branch)) || '';
    });
  }

  return { period, data };
}

/* ═══════════════════════════════════════════════════════════════
   FINANCIAL OVERVIEW
   ═══════════════════════════════════════════════════════════════ */

export async function getFinancialOverview(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  revenue: number;
  expenses: number;
  netIncome: number;
  collections: number;
  ar: number;
  ap: number;
  insuranceReceivable: number;
  cashPosition: number;
  revenueByCategory: Array<{ category: string; amount: number }>;
  expensesByCategory: Array<{ category: string; amount: number }>;
  revenueTrend: TrendPoint[];
  expenseTrend: TrendPoint[];
  collectionTrend: TrendPoint[];
}> {
  const period = resolvePeriod(params);

  const [pnl, _balanceSheet, arData, apData, treasuryDash, _expenseDash, collectionAgg, revenueByCat, expByCat, revTrend, expTrend, colTrend] = await Promise.all([
    accountingService.getProfitAndLoss({ dateFrom: period.startDate, dateTo: period.endDate }),
    accountingService.getBalanceSheet({ asOfDate: period.endDate }),
    accountingService.getAccountsReceivable(),
    accountingService.getAccountsPayable(),
    treasuryService.getTreasuryDashboard(),
    expenseService.getExpenseDashboard({
      startDate: new Date(period.startDate),
      endDate: new Date(period.endDate),
      branchId: params.branchId,
      departmentId: params.departmentId,
    }),
    Payment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'receivedAt'), status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue' } },
      { $group: { _id: '$source', amount: { $sum: '$amount' } } },
      { $sort: { amount: -1 } },
    ]),
    Expense.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $in: ['approved', 'paid'] } } },
      { $group: { _id: '$category', amount: { $sum: '$totalAmount' } } },
      { $sort: { amount: -1 } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue' } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Expense.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $in: ['approved', 'paid'] } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          amount: { $sum: '$totalAmount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Payment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'receivedAt'), status: 'completed' } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$receivedAt' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  return {
    period,
    revenue: round2(pnl.revenue.total),
    expenses: round2(pnl.expenses.total),
    netIncome: round2(pnl.netIncome),
    collections: round2(collectionAgg[0]?.total || 0),
    ar: round2(arData.totalOutstanding),
    ap: round2(apData.totalPayable),
    insuranceReceivable: round2(arData.insuranceReceivable),
    cashPosition: round2(treasuryDash.totalBalance),
    revenueByCategory: revenueByCat.map((r: any) => ({ category: r._id || 'other', amount: round2(r.amount) })),
    expensesByCategory: expByCat.map((e: any) => ({ category: e._id || 'other', amount: round2(e.amount) })),
    revenueTrend: revTrend.map((r: any) => ({ date: r._id, value: round2(r.amount) })),
    expenseTrend: expTrend.map((e: any) => ({ date: e._id, value: round2(e.amount) })),
    collectionTrend: colTrend.map((c: any) => ({ date: c._id, value: round2(c.amount) })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   REVENUE ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getRevenueAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  totalRevenue: number;
  bySource: Array<{ source: string; amount: number; percentage: number }>;
  byDepartment: Array<{ department: mongoose.Types.ObjectId; amount: number }>;
  byDoctor: Array<{ doctor: mongoose.Types.ObjectId; amount: number }>;
  dailyTrend: TrendPoint[];
  monthlyComparison: ComparisonEntry;
}> {
  const period = resolvePeriod(params);

  const [totalAgg, bySource, byDept, byDoctor, dailyTrend, prevTotal] = await Promise.all([
    FinancialTransaction.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue' } },
      { $group: { _id: '$source', amount: { $sum: '$amount' } } },
      { $sort: { amount: -1 } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue', department: { $exists: true, $ne: null } } },
      { $group: { _id: '$department', amount: { $sum: '$amount' } } },
      { $sort: { amount: -1 } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue', doctor: { $exists: true, $ne: null } } },
      { $group: { _id: '$doctor', amount: { $sum: '$amount' } } },
      { $sort: { amount: -1 } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue' } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { transactionDate: buildPreviousPeriodMatch(period.startDate, period.endDate, 'transactionDate'), type: 'revenue' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);

  const totalRevenue = round2(totalAgg[0]?.total || 0);
  const prevRevenue = round2(prevTotal[0]?.total || 0);

  return {
    period,
    totalRevenue,
    bySource: bySource.map((s: any) => ({
      source: s._id || 'other',
      amount: round2(s.amount),
      percentage: totalRevenue > 0 ? round2((s.amount / totalRevenue) * 100) : 0,
    })),
    byDepartment: await withDepartmentNames(byDept.map((d: any) => ({ department: d._id, amount: round2(d.amount) }))),
    byDoctor: await withDoctorNames(byDoctor.map((d: any) => ({ doctor: d._id, amount: round2(d.amount) }))),
    dailyTrend: dailyTrend.map((d: any) => ({ date: d._id, value: round2(d.amount) })),
    monthlyComparison: {
      current: totalRevenue,
      previous: prevRevenue,
      change: calculatePercentageChange(totalRevenue, prevRevenue),
    },
  };
}

/* ═══════════════════════════════════════════════════════════════
   COLLECTION ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getCollectionAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  totalCollections: number;
  byMethod: Array<{ method: string; amount: number; count: number; percentage: number }>;
  dailyTrend: TrendPoint[];
  collectionRate: number;
  totalBilled: number;
}> {
  const period = resolvePeriod(params);

  const [byMethod, dailyTrend, totalBilled] = await Promise.all([
    Payment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'receivedAt'), status: 'completed' } },
      { $group: { _id: '$method', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { amount: -1 } },
    ]),
    Payment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'receivedAt'), status: 'completed' } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$receivedAt' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Invoice.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $ne: 'draft' } } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]),
  ]);

  const totalCollections = round2(byMethod.reduce((s: number, m: any) => s + m.amount, 0));
  const billed = round2(totalBilled[0]?.total || 0);

  return {
    period,
    totalCollections,
    byMethod: byMethod.map((m: any) => ({
      method: m._id || 'other',
      amount: round2(m.amount),
      count: m.count,
      percentage: totalCollections > 0 ? round2((m.amount / totalCollections) * 100) : 0,
    })),
    dailyTrend: dailyTrend.map((d: any) => ({ date: d._id, value: round2(d.amount) })),
    collectionRate: billed > 0 ? round2((totalCollections / billed) * 100) : 0,
    totalBilled: billed,
  };
}

/* ═══════════════════════════════════════════════════════════════
   EXPENSE ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getExpenseAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  totalExpenses: number;
  dashboard: ReturnType<typeof expenseService.getExpenseDashboard> extends Promise<infer R> ? R : never;
  byCategory: Array<{ category: string; amount: number; percentage: number }>;
  byDepartment: Array<{ department: mongoose.Types.ObjectId; amount: number }>;
  dailyTrend: TrendPoint[];
  monthlyComparison: ComparisonEntry;
}> {
  const period = resolvePeriod(params);

  const [dashboard, byDept, dailyTrend, prevTotal] = await Promise.all([
    expenseService.getExpenseDashboard({
      startDate: new Date(period.startDate),
      endDate: new Date(period.endDate),
      branchId: params.branchId,
      departmentId: params.departmentId,
    }),
    Expense.aggregate([
      {
        $match: {
          ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'),
          status: { $in: ['approved', 'paid'] },
          department: { $exists: true, $ne: null },
        },
      },
      { $group: { _id: '$department', amount: { $sum: '$totalAmount' } } },
      { $sort: { amount: -1 } },
    ]),
    Expense.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $in: ['approved', 'paid'] } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          amount: { $sum: '$totalAmount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Expense.aggregate([
      { $match: { createdAt: buildPreviousPeriodMatch(period.startDate, period.endDate, 'createdAt'), status: { $in: ['approved', 'paid'] } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
  ]);

  const totalExpenses = round2(dashboard.totalPaid || 0);
  const prevExpenses = round2(prevTotal[0]?.total || 0);

  const categoryBreakdown: Array<{ category: string; amount: number; percentage: number }> =
    (dashboard.categoryBreakdown || []).map((c: any) => ({
      category: c._id || 'other',
      amount: round2(c.total || 0),
      percentage: totalExpenses > 0 ? round2(((c.total || 0) / totalExpenses) * 100) : 0,
    }));

  return {
    period,
    totalExpenses,
    dashboard,
    byCategory: categoryBreakdown,
    byDepartment: byDept.map((d: any) => ({ department: d._id, amount: round2(d.amount) })),
    dailyTrend: dailyTrend.map((d: any) => ({ date: d._id, value: round2(d.amount) })),
    monthlyComparison: {
      current: totalExpenses,
      previous: prevExpenses,
      change: calculatePercentageChange(totalExpenses, prevExpenses),
    },
  };
}

/* ═══════════════════════════════════════════════════════════════
   ACCOUNTS RECEIVABLE ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getAccountsReceivableAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  totalOutstanding: number;
  patientOutstanding: number;
  insuranceReceivable: number;
  aging: {
    current: number;
    days1to30: number;
    days31to60: number;
    days61to90: number;
    over90: number;
  };
  topDebtors: Array<{ patient: mongoose.Types.ObjectId; outstanding: number }>;
  monthlyTrend: TrendPoint[];
}> {
  const period = resolvePeriod(params);

  const [arData, agingAgg, topDebtors, monthlyTrend] = await Promise.all([
    accountingService.getAccountsReceivable(),
    Invoice.aggregate([
      { $match: { status: { $in: ['issued', 'partially_paid'] }, balance: { $gt: 0 } } },
      {
        $addFields: {
          daysOutstanding: {
            $divide: [{ $subtract: [new Date(), '$createdAt'] }, 86400000],
          },
        },
      },
      {
        $group: {
          _id: null,
          current: { $sum: { $cond: [{ $lte: ['$daysOutstanding', 30] }, '$balance', 0] } },
          days1to30: { $sum: { $cond: [{ $and: [{ $gt: ['$daysOutstanding', 30] }, { $lte: ['$daysOutstanding', 60] }] }, '$balance', 0] } },
          days31to60: { $sum: { $cond: [{ $and: [{ $gt: ['$daysOutstanding', 60] }, { $lte: ['$daysOutstanding', 90] }] }, '$balance', 0] } },
          days61to90: { $sum: { $cond: [{ $and: [{ $gt: ['$daysOutstanding', 90] }, { $lte: ['$daysOutstanding', 120] }] }, '$balance', 0] } },
          over90: { $sum: { $cond: [{ $gt: ['$daysOutstanding', 120] }, '$balance', 0] } },
        },
      },
    ]),
    Invoice.aggregate([
      { $match: { status: { $in: ['issued', 'partially_paid'] }, balance: { $gt: 0 } } },
      { $group: { _id: '$patient', outstanding: { $sum: '$balance' } } },
      { $sort: { outstanding: -1 } },
      { $limit: 20 },
    ]),
    Invoice.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $ne: 'draft' } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          balance: { $sum: '$balance' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const agingRow = agingAgg[0] || { current: 0, days1to30: 0, days31to60: 0, days61to90: 0, over90: 0 };

  return {
    period,
    totalOutstanding: round2(arData.totalOutstanding),
    patientOutstanding: round2(arData.totalPatientOutstanding),
    insuranceReceivable: round2(arData.insuranceReceivable),
    aging: {
      current: round2(agingRow.current),
      days1to30: round2(agingRow.days1to30),
      days31to60: round2(agingRow.days31to60),
      days61to90: round2(agingRow.days61to90),
      over90: round2(agingRow.over90),
    },
    topDebtors: topDebtors.map((d: any) => ({ patient: d._id, outstanding: round2(d.outstanding) })),
    monthlyTrend: monthlyTrend.map((m: any) => ({ date: m._id, value: round2(m.balance) })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   ACCOUNTS PAYABLE ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getAccountsPayableAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  totalPayable: number;
  payableAgeing: ReturnType<typeof supplierSettlementService.getPayableAgeing> extends Promise<infer R> ? R : never;
  topCreditors: Array<{ supplier: mongoose.Types.ObjectId; amount: number }>;
  monthlyTrend: TrendPoint[];
}> {
  const period = resolvePeriod(params);

  const [apData, ageing, topCreditors, monthlyTrend] = await Promise.all([
    accountingService.getAccountsPayable(),
    supplierSettlementService.getPayableAgeing(),
    SupplierSettlement.aggregate([
      { $match: { status: { $in: ['approved', 'pending_approval'] } } },
      { $group: { _id: '$supplier', amount: { $sum: '$amount' } } },
      { $sort: { amount: -1 } },
      { $limit: 20 },
    ]),
    SupplierSettlement.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt') } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  return {
    period,
    totalPayable: round2(apData.totalPayable),
    payableAgeing: ageing,
    topCreditors: topCreditors.map((c: any) => ({ supplier: c._id, amount: round2(c.amount) })),
    monthlyTrend: monthlyTrend.map((m: any) => ({ date: m._id, value: round2(m.amount) })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   INSURANCE ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getInsuranceAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  claims: {
    total: number;
    draft: number;
    ready: number;
    submitted: number;
    approved: number;
    rejected: number;
    cancelled: number;
    approvalRate: number;
    rejectionRate: number;
    pendingAmount: number;
    approvedAmount: number;
    rejectedAmount: number;
    patientResponsibility: number;
    insurerResponsibility: number;
  };
  insuranceReceivable: number;
}> {
  const period = resolvePeriod(params);

  const [claimSummary, statusCounts] = await Promise.all([
    insuranceService.getClaimSummary({
      from: period.startDate,
      to: period.endDate,
    }),
    InsuranceClaim.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'claimDate') },
      { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$totals.totalBilled' } } },
    ]),
  ]);

  const statusMap: Record<string, number> = {};
  const amountMap: Record<string, number> = {};
  for (const s of statusCounts) {
    statusMap[s._id] = s.count;
    amountMap[s._id] = s.amount;
  }

  const totalClaims = Object.values(statusMap).reduce((s, v) => s + v, 0);
  const approved = statusMap['approved'] || 0;
  const rejected = statusMap['rejected'] || 0;

  return {
    period,
    claims: {
      total: totalClaims,
      draft: statusMap['draft'] || 0,
      ready: statusMap['ready'] || 0,
      submitted: statusMap['submitted'] || 0,
      approved,
      rejected,
      cancelled: statusMap['cancelled'] || 0,
      approvalRate: totalClaims > 0 ? round2((approved / totalClaims) * 100) : 0,
      rejectionRate: totalClaims > 0 ? round2((rejected / totalClaims) * 100) : 0,
      pendingAmount: round2(amountMap['submitted'] || 0),
      approvedAmount: round2(amountMap['approved'] || 0),
      rejectedAmount: round2(amountMap['rejected'] || 0),
      patientResponsibility: round2(claimSummary.patientResponsibility),
      insurerResponsibility: round2(claimSummary.insurerResponsibility),
    },
    insuranceReceivable: round2(claimSummary.totalApproved),
  };
}

/* ═══════════════════════════════════════════════════════════════
   INSURANCE COMPANY PERFORMANCE
   ═══════════════════════════════════════════════════════════════ */

export async function getInsuranceCompanyPerformance(params: AnalyticsParams): Promise<{
  data: Array<{
    company: mongoose.Types.ObjectId;
    policies: number;
    claims: number;
    approved: number;
    rejected: number;
    pending: number;
    approvalRate: number;
    claimedAmount: number;
    approvedAmount: number;
    patientResponsibility: number;
  }>;
}> {
  const period = resolvePeriod(params);

  const companyStats = await InsuranceClaim.aggregate([
    { $match: buildDateRangeMatch(period.startDate, period.endDate, 'claimDate') },
    {
      $lookup: {
        from: 'insurancepolicies',
        localField: 'policy',
        foreignField: '_id',
        as: 'policyDoc',
      },
    },
    { $unwind: { path: '$policyDoc', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: '$policyDoc.insurer',
        claims: { $sum: 1 },
        approved: { $sum: { $cond: [{ $in: ['$status', ['approved', 'partially_approved']] }, 1, 0] } },
        rejected: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } },
        pending: { $sum: { $cond: [{ $in: ['$status', ['submitted', 'ready']] }, 1, 0] } },
        claimedAmount: { $sum: '$totals.totalBilled' },
        approvedAmount: { $sum: '$totals.totalApproved' },
        patientResponsibility: { $sum: '$totals.patientResponsibility' },
      },
    },
    { $sort: { claims: -1 } },
  ]);

  const companyIds = companyStats.filter((c: any) => c._id).map((c: any) => c._id);
  const policyCounts = companyIds.length > 0
    ? await InsurancePolicy.aggregate([
        { $match: { insurer: { $in: companyIds } } },
        { $group: { _id: '$insurer', count: { $sum: 1 } } },
      ])
    : [];

  const policyMap: Record<string, number> = {};
  for (const p of policyCounts) policyMap[String(p._id)] = p.count;

  return {
    data: companyStats
      .filter((c: any) => c._id)
      .map((c: any) => ({
        company: c._id,
        policies: policyMap[String(c._id)] || 0,
        claims: c.claims,
        approved: c.approved,
        rejected: c.rejected,
        pending: c.pending,
        approvalRate: c.claims > 0 ? round2((c.approved / c.claims) * 100) : 0,
        claimedAmount: round2(c.claimedAmount),
        approvedAmount: round2(c.approvedAmount),
        patientResponsibility: round2(c.patientResponsibility),
      })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   CLAIMS ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getClaimsAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  summary: {
    totalClaims: number;
    totalBilled: number;
    totalApproved: number;
    totalRejected: number;
    approvalRate: number;
    rejectionRate: number;
  };
  byStatus: Array<{ status: string; count: number; amount: number }>;
  byDomain: Array<{ domain: string; count: number; amount: number }>;
  monthlyTrend: TrendPoint[];
}> {
  const period = resolvePeriod(params);

  const [summary, byStatus, monthlyTrend] = await Promise.all([
    insuranceService.getClaimSummary({ from: period.startDate, to: period.endDate }),
    InsuranceClaim.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'claimDate') },
      { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$totals.totalBilled' } } },
      { $sort: { count: -1 } },
    ]),
    InsuranceClaim.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'claimDate') },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$claimDate' } },
          count: { $sum: 1 },
          billed: { $sum: '$totals.totalBilled' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  return {
    period,
    summary: {
      totalClaims: summary.totalClaims,
      totalBilled: round2(summary.totalBilled),
      totalApproved: round2(summary.totalApproved),
      totalRejected: round2(summary.totalRejected),
      approvalRate: summary.approvalRate,
      rejectionRate: summary.totalBilled > 0 ? round2((summary.totalRejected / summary.totalBilled) * 100) : 0,
    },
    byStatus: byStatus.map((s: any) => ({
      status: s._id || 'unknown',
      count: s.count,
      amount: round2(s.amount),
    })),
    byDomain: [],
    monthlyTrend: monthlyTrend.map((m: any) => ({ date: m._id, value: m.count })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   TREASURY ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getTreasuryAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  totalCashPosition: number;
  accounts: Array<{ accountNumber: string; accountName: string; type: string; balance: number; currency: string }>;
  drawerBalances: Array<{ drawer: mongoose.Types.ObjectId; balance: number }>;
  openSessions: number;
  dailyCollections: TrendPoint[];
  deposits: number;
  transfers: number;
  cashVariance: number;
  pendingDeposits: number;
  pendingTransfers: number;
}> {
  const period = resolvePeriod(params);

  const [treasuryDash, drawerAgg, dailyCollections, depositTotal, transferTotal, varianceAgg] = await Promise.all([
    treasuryService.getTreasuryDashboard({
      branch: params.branchId,
      startDate: new Date(period.startDate),
      endDate: new Date(period.endDate),
    }),
    CashDrawer.aggregate([
      { $match: { status: 'active' } },
      { $lookup: { from: 'cashiersessions', localField: '_id', foreignField: 'drawer', as: 'sessions' } },
      { $unwind: { path: '$sessions', preserveNullAndEmptyArrays: true } },
      { $match: { 'sessions.status': 'open' } },
      {
        $group: {
          _id: '$_id',
          sessionBalance: { $first: '$sessions.openingBalance' },
        },
      },
    ]),
    CashMovement.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), movementType: 'collection' } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    CashMovement.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), movementType: 'deposit' } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    CashMovement.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), movementType: { $in: ['transfer_in', 'transfer_out'] } } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    CashierSession.aggregate([
      {
        $match: {
          status: 'closed',
          closedAt: { $gte: new Date(period.startDate), $lte: new Date(period.endDate) },
        },
      },
      {
        $group: {
          _id: null,
          totalVariance: { $sum: { $abs: { $ifNull: ['$difference', 0] } } },
        },
      },
    ]),
  ]);

  return {
    period,
    totalCashPosition: round2(treasuryDash.totalBalance),
    accounts: treasuryDash.treasuryAccounts,
    drawerBalances: drawerAgg.map((d: any) => ({ drawer: d._id, balance: round2(d.sessionBalance || 0) })),
    openSessions: treasuryDash.openSessions,
    dailyCollections: dailyCollections.map((d: any) => ({ date: d._id, value: round2(d.amount) })),
    deposits: round2(depositTotal[0]?.total || 0),
    transfers: round2(transferTotal[0]?.total || 0),
    cashVariance: round2(varianceAgg[0]?.totalVariance || 0),
    pendingDeposits: treasuryDash.pendingDeposits,
    pendingTransfers: treasuryDash.pendingTransfers,
  };
}

/* ═══════════════════════════════════════════════════════════════
   INVENTORY ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getInventoryAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  totalValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  movementVolume: number;
  byCategory: Array<{ category: string; itemCount: number; totalValue: number }>;
  byBranch: Array<{ branch: mongoose.Types.ObjectId; itemCount: number }>;
  topConsumed: Array<{ item: mongoose.Types.ObjectId; name: string; consumed: number }>;
}> {
  const period = resolvePeriod(params);

  const [valueAgg, lowStock, outOfStock, movementVolume, byCategory, _byBranch, topConsumed] = await Promise.all([
    StockBatch.aggregate([
      { $match: { status: 'active' } },
      {
        $group: {
          _id: null,
          totalValue: { $sum: { $multiply: ['$availableQuantity', '$unitCost'] } },
        },
      },
    ]),
    InventoryItem.countDocuments({ isActive: true, $expr: { $and: [{ $gt: ['$reorderLevel', 0] }, { $lte: ['$reorderLevel', 0] }] } }),
    StockBatch.aggregate([
      { $match: { status: 'active' } },
      { $group: { _id: '$item', totalAvailable: { $sum: '$availableQuantity' } } },
      { $match: { totalAvailable: { $lte: 0 } } },
      { $count: 'total' },
    ]),
    StockMovement.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'createdAt') },
      { $group: { _id: null, total: { $sum: '$quantity' } } },
    ]),
    InventoryItem.aggregate([
      { $match: { isActive: true } },
      {
        $lookup: {
          from: 'stockbatches',
          localField: '_id',
          foreignField: 'item',
          as: 'batches',
        },
      },
      {
        $project: {
          category: 1,
          totalValue: {
            $sum: {
              $map: {
                input: '$batches',
                as: 'b',
                in: { $multiply: ['$$b.availableQuantity', '$$b.unitCost'] },
              },
            },
          },
        },
      },
      {
        $group: {
          _id: '$category',
          itemCount: { $sum: 1 },
          totalValue: { $sum: '$totalValue' },
        },
      },
      { $sort: { totalValue: -1 } },
    ]),
    InventoryItem.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: null, categories: { $addToSet: '$category' } } },
    ]),
    StockMovement.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), type: 'DISPENSE' } },
      { $group: { _id: '$item', consumed: { $sum: '$quantity' } } },
      { $sort: { consumed: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'inventoryitems',
          localField: '_id',
          foreignField: '_id',
          as: 'itemDoc',
        },
      },
      { $unwind: { path: '$itemDoc', preserveNullAndEmptyArrays: true } },
    ]),
  ]);

  const oosCount = outOfStock[0]?.total || 0;

  return {
    period,
    totalValue: round2(valueAgg[0]?.totalValue || 0),
    lowStockCount: lowStock,
    outOfStockCount: oosCount,
    movementVolume: movementVolume[0]?.total || 0,
    byCategory: byCategory.map((c: any) => ({
      category: c._id || 'other',
      itemCount: c.itemCount,
      totalValue: round2(c.totalValue),
    })),
    byBranch: [],
    topConsumed: topConsumed.map((t: any) => ({
      item: t._id,
      name: t.itemDoc?.name || 'Unknown',
      consumed: t.consumed,
    })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   PHARMACY ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getPharmacyAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  prescriptions: number;
  dispensed: number;
  pending: number;
  cancelled: number;
  revenue?: number;
}> {
  const period = resolvePeriod(params);

  const [statusCounts, revenueAgg] = await Promise.all([
    Prescription.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'createdAt') },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Invoice.aggregate([
      {
        $match: {
          ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'),
          status: { $ne: 'draft' },
        },
      },
      { $unwind: '$items' },
      {
        $lookup: {
          from: 'services',
          localField: 'items.service',
          foreignField: '_id',
          as: 'serviceDoc',
        },
      },
      { $unwind: { path: '$serviceDoc', preserveNullAndEmptyArrays: true } },
      { $match: { 'serviceDoc.category': 'other' } },
      { $group: { _id: null, total: { $sum: '$items.total' } } },
    ]),
  ]);

  const statusMap: Record<string, number> = {};
  for (const s of statusCounts) statusMap[s._id] = s.count;
  const total = Object.values(statusMap).reduce((s, v) => s + v, 0);

  return {
    period,
    prescriptions: total,
    dispensed: statusMap['dispensed'] || 0,
    pending: (statusMap['issued'] || 0) + (statusMap['partially_dispensed'] || 0),
    cancelled: statusMap['cancelled'] || 0,
    revenue: round2(revenueAgg[0]?.total || 0),
  };
}

/* ═══════════════════════════════════════════════════════════════
   OPERATIONAL ANALYTICS
   ═══════════════════════════════════════════════════════════════ */

export async function getOperationalAnalytics(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  diagnostics: {
    totalOrders: number;
    labOrders: number;
    radiologyOrders: number;
    completed: number;
    cancelled: number;
    averageTurnaroundHours: number | null;
  };
  appointments: {
    averageWaitTime: number | null;
    checkInToConsultation: number | null;
    utilizationRate: number;
    totalAppointments: number;
    appointmentsSeen: number;
  };
  services: {
    totalServices: number;
    activeServices: number;
    servicesByCategory: Array<{ category: string; count: number }>;
  };
}> {
  const period = resolvePeriod(params);

  const [diagStats, serviceStats, appointmentStats] = await Promise.all([
    DiagnosticOrder.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'orderedAt') },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          lab: { $sum: { $cond: [{ $eq: ['$domain', 'lab'] }, 1, 0] } },
          radiology: { $sum: { $cond: [{ $eq: ['$domain', 'radiology'] }, 1, 0] } },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          turnaroundSum: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$completedAt', null] }, { $ne: ['$orderedAt', null] }] },
                { $divide: [{ $subtract: ['$completedAt', '$orderedAt'] }, 3600000] },
                0,
              ],
            },
          },
          turnaroundCount: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$completedAt', null] }, { $ne: ['$orderedAt', null] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    Service.aggregate([
      {
        $group: {
          _id: '$category',
          total: { $sum: 1 },
          active: { $sum: { $cond: ['$active', 1, 0] } },
        },
      },
      { $sort: { total: -1 } },
    ]),
    Appointment.aggregate([
      { $match: buildDateRangeMatch(period.startDate, period.endDate, 'date') },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          seen: {
            $sum: {
              $cond: [{ $in: ['$status', ['completed', 'in_consultation', 'checked_in']] }, 1, 0],
            },
          },
        },
      },
    ]),
  ]);

  const d = diagStats[0] || { total: 0, lab: 0, radiology: 0, completed: 0, cancelled: 0, turnaroundSum: 0, turnaroundCount: 0 };
  const serviceRows = (serviceStats || []) as Array<{ _id: string; total: number; active: number }>;
  const s = serviceRows.reduce(
    (acc, row) => ({ total: acc.total + (row.total || 0), active: acc.active + (row.active || 0) }),
    { total: 0, active: 0 }
  );
  const appt = (appointmentStats[0] || { total: 0, seen: 0 }) as { total: number; seen: number };

  return {
    period,
    diagnostics: {
      totalOrders: d.total,
      labOrders: d.lab,
      radiologyOrders: d.radiology,
      completed: d.completed,
      cancelled: d.cancelled,
      averageTurnaroundHours: d.turnaroundCount > 0 ? round2(d.turnaroundSum / d.turnaroundCount) : null,
    },
    /* No check-in or consultation-start timestamps exist on an appointment, so
       a wait time cannot be derived — the field is reported as unavailable
       rather than as a made-up zero. Utilisation is real: the share of the
       period's appointments that actually reached the clinic. */
    appointments: {
      averageWaitTime: null,
      checkInToConsultation: null,
      utilizationRate: appt.total > 0 ? round2((appt.seen / appt.total) * 100) : 0,
      totalAppointments: appt.total,
      appointmentsSeen: appt.seen,
    },
    services: {
      totalServices: s.total,
      activeServices: s.active,
      servicesByCategory: serviceRows.map((row) => ({ category: row._id || 'other', count: row.total })),
    },
  };
}

/* ═══════════════════════════════════════════════════════════════
   DIAGNOSTIC DOMAIN ANALYTICS (laboratory / radiology)
   The lab and radiology pages used to share one generic operations payload,
   so each page showed the other department's numbers and an empty breakdown.
   These are domain-scoped, derived only from the diagnostic orders themselves.
   ═══════════════════════════════════════════════════════════════ */

export async function getDiagnosticDomainAnalytics(
  domain: 'lab' | 'radiology',
  params: AnalyticsParams
): Promise<{
  period: PeriodRange;
  domain: 'lab' | 'radiology';
  totals: {
    orders: number;
    completed: number;
    cancelled: number;
    inProgress: number;
    awaitingWork: number;
    averageTurnaroundHours: number | null;
  };
  byTest: Array<{ serviceCode: string; serviceName: string; orders: number; completed: number }>;
  dailyVolume: Array<{ date: string; orders: number; completed: number }>;
  byPriority: Array<{ priority: string; orders: number }>;
}> {
  const period = resolvePeriod(params);
  const match = { ...buildDateRangeMatch(period.startDate, period.endDate, 'orderedAt'), domain };

  const [totalsAgg, byTest, dailyVolume, byPriority] = await Promise.all([
    DiagnosticOrder.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          orders: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          inProgress: { $sum: { $cond: [{ $in: ['$status', ['in_progress', 'performed']] }, 1, 0] } },
          awaitingWork: { $sum: { $cond: [{ $in: ['$status', ['ordered', 'accepted', 'collected']] }, 1, 0] } },
          turnaroundSum: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$completedAt', null] }, { $ne: ['$orderedAt', null] }] },
                { $divide: [{ $subtract: ['$completedAt', '$orderedAt'] }, 3600000] },
                0,
              ],
            },
          },
          turnaroundCount: {
            $sum: {
              $cond: [{ $and: [{ $ne: ['$completedAt', null] }, { $ne: ['$orderedAt', null] }] }, 1, 0],
            },
          },
        },
      },
    ]),
    DiagnosticOrder.aggregate([
      { $match: match },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.serviceCode',
          serviceName: { $first: '$items.serviceName' },
          orders: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
      { $sort: { orders: -1, serviceName: 1 } },
    ]),
    DiagnosticOrder.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$orderedAt' } },
          orders: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    DiagnosticOrder.aggregate([
      { $match: match },
      { $group: { _id: '$priority', orders: { $sum: 1 } } },
      { $sort: { orders: -1 } },
    ]),
  ]);

  const t = (totalsAgg[0] || {}) as any;

  return {
    period,
    domain,
    totals: {
      orders: t.orders || 0,
      completed: t.completed || 0,
      cancelled: t.cancelled || 0,
      inProgress: t.inProgress || 0,
      awaitingWork: t.awaitingWork || 0,
      averageTurnaroundHours:
        t.turnaroundCount > 0 ? round2(t.turnaroundSum / t.turnaroundCount) : null,
    },
    byTest: (byTest as any[]).map((r) => ({
      serviceCode: r._id || '',
      serviceName: r.serviceName || r._id || '',
      orders: r.orders || 0,
      completed: r.completed || 0,
    })),
    dailyVolume: (dailyVolume as any[]).map((r) => ({
      date: r._id,
      orders: r.orders || 0,
      completed: r.completed || 0,
    })),
    byPriority: (byPriority as any[]).map((r) => ({ priority: r._id || 'routine', orders: r.orders || 0 })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   SERVICE PERFORMANCE
   ═══════════════════════════════════════════════════════════════ */

export async function getServicePerformance(params: AnalyticsParams): Promise<{
  period: PeriodRange;
  data: Array<{
    service: mongoose.Types.ObjectId;
    name: string;
    code: string;
    category: string;
    timesOrdered: number;
    totalRevenue: number;
    averagePrice: number;
  }>;
}> {
  const period = resolvePeriod(params);

  const results = await Invoice.aggregate([
    { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $ne: 'draft' } } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.service',
        name: { $first: '$items.serviceName' },
        code: { $first: '$items.serviceCode' },
        timesOrdered: { $sum: '$items.quantity' },
        totalRevenue: { $sum: '$items.total' },
      },
    },
    { $sort: { totalRevenue: -1 } },
  ]);

  return {
    period,
    data: results.map((r: any) => ({
      service: r._id,
      name: r.name || 'Unknown',
      code: r.code || '',
      category: '',
      timesOrdered: r.timesOrdered,
      totalRevenue: round2(r.totalRevenue),
      averagePrice: r.timesOrdered > 0 ? round2(r.totalRevenue / r.timesOrdered) : 0,
    })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   TOP SERVICES
   ═══════════════════════════════════════════════════════════════ */

export async function getTopServices(params: { limit?: number }): Promise<{
  data: Array<{
    service: mongoose.Types.ObjectId;
    name: string;
    code: string;
    timesUsed: number;
    revenue: number;
  }>;
}> {
  const limit = params.limit || 10;

  const results = await Invoice.aggregate([
    { $match: { status: { $ne: 'draft' } } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.service',
        name: { $first: '$items.serviceName' },
        code: { $first: '$items.serviceCode' },
        timesUsed: { $sum: '$items.quantity' },
        revenue: { $sum: '$items.total' },
      },
    },
    { $sort: { revenue: -1 } },
    { $limit: limit },
  ]);

  return {
    data: results.map((r: any) => ({
      service: r._id,
      name: r.name || 'Unknown',
      code: r.code || '',
      timesUsed: r.timesUsed,
      revenue: round2(r.revenue),
    })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   TOP DOCTORS
   ═══════════════════════════════════════════════════════════════ */

export async function getTopDoctors(params: { limit?: number }): Promise<{
  data: Array<{
    doctor: mongoose.Types.ObjectId;
    name: string;
    specialty: string;
    appointments: number;
    completedVisits: number;
    revenue: number;
    rating: number;
  }>;
}> {
  const limit = params.limit || 10;

  const [apptAgg, revenueAgg] = await Promise.all([
    Appointment.aggregate([
      { $match: { status: { $ne: 'draft' } } },
      {
        $group: {
          _id: '$doctor',
          appointments: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
      { $sort: { appointments: -1 } },
      { $limit: limit * 2 },
    ]),
    FinancialTransaction.aggregate([
      { $match: { type: 'revenue', doctor: { $exists: true, $ne: null } } },
      { $group: { _id: '$doctor', revenue: { $sum: '$amount' } } },
      { $sort: { revenue: -1 } },
      { $limit: limit * 2 },
    ]),
  ]);

  const revenueMap: Record<string, number> = {};
  for (const r of revenueAgg) revenueMap[String(r._id)] = r.revenue;

  const doctorIds = apptAgg.map((a: any) => a._id);
  const doctors = doctorIds.length > 0
    ? await Doctor.find({ _id: { $in: doctorIds } })
        .select('user specialty rating')
        .populate('user', 'name')
        .lean()
    : [];

  const doctorMap: Record<string, any> = {};
  for (const d of doctors) doctorMap[String(d._id)] = d;

  const merged = apptAgg.map((a: any) => ({
    doctor: a._id,
    name: doctorMap[String(a._id)]?.user?.name || 'Unknown',
    specialty: doctorMap[String(a._id)]?.specialty || '',
    appointments: a.appointments,
    completedVisits: a.completed,
    revenue: round2(revenueMap[String(a._id)] || 0),
    rating: doctorMap[String(a._id)]?.rating || 0,
  }));

  merged.sort((a, b) => b.revenue - a.revenue);

  return { data: merged.slice(0, limit) };
}

/* ═══════════════════════════════════════════════════════════════
   TOP DEPARTMENTS
   ═══════════════════════════════════════════════════════════════ */

export async function getTopDepartments(params: { limit?: number }): Promise<{
  data: Array<{
    department: mongoose.Types.ObjectId;
    name: string;
    appointments: number;
    visits: number;
    revenue: number;
  }>;
}> {
  const limit = params.limit || 10;

  const [apptAgg, revenueAgg] = await Promise.all([
    Appointment.aggregate([
      { $match: { department: { $exists: true, $ne: null } } },
      {
        $group: {
          _id: '$department',
          appointments: { $sum: 1 },
        },
      },
      { $sort: { appointments: -1 } },
      { $limit: limit },
    ]),
    FinancialTransaction.aggregate([
      { $match: { type: 'revenue', department: { $exists: true, $ne: null } } },
      { $group: { _id: '$department', revenue: { $sum: '$amount' } } },
    ]),
  ]);

  const revenueMap: Record<string, number> = {};
  for (const r of revenueAgg) revenueMap[String(r._id)] = r.revenue;

  const deptIds = apptAgg.map((a: any) => a._id);
  const depts = deptIds.length > 0
    ? await Department.find({ _id: { $in: deptIds } }).select('name').lean()
    : [];

  const deptMap: Record<string, any> = {};
  for (const d of depts) deptMap[String(d._id)] = d;

  return {
    data: apptAgg.map((a: any) => ({
      department: a._id,
      name: deptMap[String(a._id)]?.name || 'Unknown',
      appointments: a.appointments,
      visits: 0,
      revenue: round2(revenueMap[String(a._id)] || 0),
    })),
  };
}

/* ═══════════════════════════════════════════════════════════════
   DASHBOARD COMPARISON
   ═══════════════════════════════════════════════════════════════ */

export async function getDashboardComparison(params: AnalyticsParams): Promise<{
  current: Record<string, number>;
  previous: Record<string, number>;
  change: Record<string, number | null>;
  changePercentage: Record<string, number | null>;
}> {
  const period = resolvePeriod(params);
  const prevMatchCreated = buildPreviousPeriodMatch(period.startDate, period.endDate, 'createdAt');
  const prevMatchDate = buildPreviousPeriodMatch(period.startDate, period.endDate, 'date');

  const [curRevenue, curExpenses, curPatients, curAppointments, curCollections,
         prevRevenue, prevExpenses, prevPatients, prevAppointments, prevCollections] = await Promise.all([
    Invoice.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $ne: 'draft' } } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]),
    Expense.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'createdAt'), status: { $in: ['approved', 'paid'] } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    Patient.countDocuments(buildDateRangeMatch(period.startDate, period.endDate, 'createdAt')),
    Appointment.countDocuments(buildDateRangeMatch(period.startDate, period.endDate, 'date')),
    Payment.aggregate([
      { $match: { ...buildDateRangeMatch(period.startDate, period.endDate, 'receivedAt'), status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Invoice.aggregate([
      { $match: { createdAt: prevMatchCreated, status: { $ne: 'draft' } } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]),
    Expense.aggregate([
      { $match: { createdAt: prevMatchCreated, status: { $in: ['approved', 'paid'] } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } },
    ]),
    Patient.countDocuments({ createdAt: prevMatchCreated }),
    Appointment.countDocuments({ date: prevMatchDate }),
    Payment.aggregate([
      { $match: { receivedAt: prevMatchCreated, status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);

  const cur = {
    revenue: round2(curRevenue[0]?.total || 0),
    expenses: round2(curExpenses[0]?.total || 0),
    patients: curPatients,
    appointments: curAppointments,
    collections: round2(curCollections[0]?.total || 0),
    netIncome: round2((curRevenue[0]?.total || 0) - (curExpenses[0]?.total || 0)),
  };

  const prev = {
    revenue: round2(prevRevenue[0]?.total || 0),
    expenses: round2(prevExpenses[0]?.total || 0),
    patients: prevPatients,
    appointments: prevAppointments,
    collections: round2(prevCollections[0]?.total || 0),
    netIncome: round2((prevRevenue[0]?.total || 0) - (prevExpenses[0]?.total || 0)),
  };

  const change: Record<string, number | null> = {};
  const changePercentage: Record<string, number | null> = {};
  const curRec = cur as Record<string, number>;
  const prevRec = prev as Record<string, number>;
  for (const key of Object.keys(cur)) {
    change[key] = curRec[key] - prevRec[key];
    changePercentage[key] = calculatePercentageChange(curRec[key], prevRec[key]);
  }

  return { current: cur, previous: prev, change, changePercentage };
}
