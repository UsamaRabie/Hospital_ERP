import mongoose from 'mongoose';
import Ward from '../models/Ward';
import Room from '../models/Room';
import Bed from '../models/Bed';
import InpatientAdmission from '../models/InpatientAdmission';
import { isValidId } from './inpatientWardService';
import { AppError } from './invoiceService';

/* Phase 16 — inpatient operational analytics. Read-only aggregation pipelines.
 * Every rate that could divide by zero returns null (never NaN). The finance
 * view is intentionally out of scope here: billing lives in the canonical
 * Invoice module; this service reports bed occupancy / admission / discharge /
 * length-of-stay only. */

function buildBranchScope(filters: { branch?: string; ward?: string }) {
  if (filters.branch && !isValidId(filters.branch)) throw new AppError(400, 'معرف الفرع غير صالح', 'INVALID_ID');
  if (filters.ward && !isValidId(filters.ward)) throw new AppError(400, 'معرف الجناح غير صالح', 'INVALID_ID');
  return {
    ...(filters.branch ? { branch: new mongoose.Types.ObjectId(filters.branch) } : {}),
    ...(filters.ward ? { ward: new mongoose.Types.ObjectId(filters.ward) } : {}),
  };
}

/** Live occupancy: beds per ward w/ occupied vs available vs maintenance. */
export async function occupancyAnalytics(filters: { branch?: string; ward?: string }) {
  const wardScope = filters.ward
    ? { _id: filters.ward }
    : { ...(filters.branch ? { branch: filters.branch } : {}), active: true };

  const wards = await Ward.find(wardScope).lean();
  const rows: Array<Record<string, unknown>> = [];

  for (const ward of wards) {
    const rooms = await Room.find({ ward: ward._id }).lean();
    const bedIds = await Bed.find({ ward: ward._id, active: true }).select('_id').lean();
    const bedIdArray = bedIds.map((b) => b._id);
    const totalBeds = bedIdArray.length;
    const occupied = bedIdArray.length
      ? await InpatientAdmission.countDocuments({ bed: { $in: bedIdArray }, activeFlag: true, status: { $in: ['admitted', 'on_leave', 'ready_for_discharge'] } })
      : 0;
    const maintenance = bedIdArray.length
      ? await Bed.countDocuments({ _id: { $in: bedIdArray }, status: { $in: ['maintenance', 'blocked', 'inactive'] }, currentAdmission: null })
      : 0;
    rows.push({
      id: ward._id,
      wardCode: ward.wardCode,
      name: ward.name,
      wardType: ward.wardType,
      totalBeds,
      occupiedBeds: occupied,
      maintenanceBeds: maintenance,
      availableBeds: totalBeds - occupied - maintenance,
      occupantCount: occupied,
      occupancyRate: totalBeds > 0 ? Math.round((occupied / totalBeds) * 1000) / 1000 : null,
      roomCount: rooms.length,
    });
  }
  const totals: { totalBeds: number; occupiedBeds: number; maintenanceBeds: number; availableBeds: number; occupancyRate: number | null } = {
    totalBeds: 0,
    occupiedBeds: 0,
    maintenanceBeds: 0,
    availableBeds: 0,
    occupancyRate: null,
  };
  for (const r of rows) {
    totals.totalBeds += r.totalBeds as number;
    totals.occupiedBeds += r.occupiedBeds as number;
    totals.maintenanceBeds += r.maintenanceBeds as number;
  }
  totals.availableBeds = totals.totalBeds - totals.occupiedBeds - totals.maintenanceBeds;
  totals.occupancyRate = totals.totalBeds > 0 ? Math.round((totals.occupiedBeds / totals.totalBeds) * 1000) / 1000 : null;
  return { wards: rows, totals };
}

/** Admission volume in a date window, bucketed by day. */
export async function admissionTrendAnalytics(filters: { branch?: string; ward?: string; from?: string; to?: string }) {
  const scope = buildBranchScope(filters);
  const match: Record<string, unknown> = { ...scope };
  if (filters.from || filters.to) {
    const d: Record<string, unknown> = {};
    if (filters.from) d.$gte = new Date(filters.from);
    if (filters.to) d.$lte = new Date(filters.to);
    match.admittedAt = d;
  }
  const days = await InpatientAdmission.aggregate([
    { $match: match },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$admittedAt' } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  const total = await InpatientAdmission.countDocuments(match);
  const types = await InpatientAdmission.aggregate([
    { $match: match },
    { $group: { _id: '$admissionType', count: { $sum: 1 } } },
  ]);
  const priorities = await InpatientAdmission.aggregate([
    { $match: match },
    { $group: { _id: '$priority', count: { $sum: 1 } } },
  ]);
  return {
    total,
    days: days.map((d) => ({ date: d._id, count: d.count })),
    byType: Object.fromEntries(types.map((t) => [t._id ?? 'unknown', t.count])),
    byPriority: Object.fromEntries(priorities.map((p) => [p._id ?? 'unknown', p.count])),
  };
}

/** Discharge volume + LOS + disposition mix in a date window. */
export async function dischargeTrendAnalytics(filters: { branch?: string; ward?: string; from?: string; to?: string }) {
  const scope = buildBranchScope(filters);
  const matchBase: Record<string, unknown> = { ...scope, status: 'discharged', actualDischargeDate: { $exists: true } };
  if (filters.from || filters.to) {
    const d: Record<string, unknown> = {};
    if (filters.from) d.$gte = new Date(filters.from);
    if (filters.to) d.$lte = new Date(filters.to);
    matchBase.actualDischargeDate = d;
  }
  const days = await InpatientAdmission.aggregate([
    { $match: matchBase },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$actualDischargeDate' } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  const dispositions = await InpatientAdmission.aggregate([
    { $match: matchBase },
    { $group: { _id: '$dischargeDisposition', count: { $sum: 1 } } },
  ]);
  const los = await InpatientAdmission.aggregate([
    { $match: matchBase },
    { $group: { _id: null, avg: { $avg: '$lengthOfStayDays' }, count: { $sum: 1 } } },
  ]);
  const total = await InpatientAdmission.countDocuments(matchBase);
  return {
    total,
    days: days.map((d) => ({ date: d._id, count: d.count })),
    byDisposition: Object.fromEntries(dispositions.map((x) => [x._id ?? 'unknown', x.count])),
    avgLengthOfStayDays: total > 0 ? Math.round((los[0]?.avg ?? 0) * 10) / 10 : null,
  };
}

/** Bed utilisation rollup by ward incl. currently-admitted census. */
export async function censusAnalytics(filters: { branch?: string; ward?: string }) {
  const scope = buildBranchScope(filters);
  const activeMatch: Record<string, unknown> = {
    ...scope,
    activeFlag: true,
    status: { $in: ['admitted', 'on_leave', 'ready_for_discharge'] },
  };
  const census = await InpatientAdmission.aggregate([
    { $match: activeMatch },
    {
      $group: {
        _id: { ward: '$ward' },
        patients: { $addToSet: '$patient' },
        count: { $sum: 1 },
      },
    },
  ]);
  const byWard = await Promise.all(
    census.map(async (c) => {
      const ward = await Ward.findById(c._id.ward).select('wardCode name wardType').lean();
      const bedIds = await Bed.find({ ward: c._id.ward, active: true }).select('_id').lean();
      const totalBeds = bedIds.length;
      const occupied = c.count;
      return {
        ward: c._id.ward,
        wardCode: ward?.wardCode ?? null,
        name: ward?.name ?? null,
        wardType: ward?.wardType ?? null,
        activeAdmissions: occupied,
        uniquePatients: c.patients.length,
        totalBeds,
        occupancyRate: totalBeds > 0 ? Math.round((occupied / totalBeds) * 1000) / 1000 : null,
      };
    })
  );
  const totalActive = census.reduce((acc, c) => acc + c.count, 0);
  return { byWard, totalActiveAdmissions: totalActive };
}

/** Top-level dashboard combining the operational KPIs. */
export async function inpatientDashboard(filters: { branch?: string; ward?: string; from?: string; to?: string }) {
  const [occupancy, admissions, discharges, census] = await Promise.all([
    occupancyAnalytics(filters),
    admissionTrendAnalytics(filters),
    dischargeTrendAnalytics(filters),
    censusAnalytics(filters),
  ]);
  return {
    asOf: new Date().toISOString(),
    occupancy,
    admissions,
    discharges,
    census,
  };
}

export function isValidIdPublic(v: unknown): boolean {
  return typeof v === 'string' && mongoose.isValidObjectId(v);
}
