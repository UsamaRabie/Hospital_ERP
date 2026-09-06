import { Response, NextFunction } from 'express';
import Appointment from '../models/Appointment';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import User from '../models/User';
import FinancialTransaction from '../models/FinancialTransaction';
import Expense from '../models/Expense';
import Salary from '../models/Salary';
import Employee from '../models/Employee';
import { AuthRequest } from '../types';

function startOfDay(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function endOfDay(d = new Date()): Date {
  const s = startOfDay(d);
  return new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1);
}
function startOfMonth(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/**
 * Role-aware dashboard endpoint.
 * Each role receives only the cards/metrics it is permitted to see.
 */
export const getDashboardSummary = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const role = req.user!.role;
    const perms = req.user!.permissions || [];
    const todayStart = startOfDay();
    const todayEnd = endOfDay();
    const monthStart = startOfMonth();

    /* ---------- PATIENT ---------- */
    if (role === 'patient') {
      const patient = await Patient.findOne({ user: req.user?.id });
      if (!patient) {
        res.status(404).json({ message: 'المريض غير موجود' });
        return;
      }
      const [upcoming, recent] = await Promise.all([
        Appointment.countDocuments({
          patient: patient._id,
          date: { $gte: todayStart },
          status: { $in: ['pending', 'confirmed', 'checked_in', 'in_consultation'] },
        }),
        Appointment.find({ patient: patient._id })
          .sort({ createdAt: -1 })
          .limit(3)
          .populate({ path: 'doctor', populate: { path: 'user', select: 'name avatar' } })
          .select('date startTime status'),
      ]);
      res.json({
        success: true,
        dashboard: {
          role,
          upcomingCount: upcoming,
          recentAppointments: recent.map((a: any) => ({
            _id: a._id,
            date: a.date,
            startTime: a.startTime,
            status: a.status,
            doctorName: a.doctor?.user?.name || '',
            doctorAvatar: a.doctor?.user?.avatar || '',
          })),
        },
      });
      return;
    }

    /* ---------- DOCTOR ---------- */
    if (role === 'doctor') {
      const doctor = await Doctor.findOne({ user: req.user?.id });
      if (!doctor) {
        res.status(404).json({ message: 'الطبيب غير موجود' });
        return;
      }

      const [todayQueue, pendingConfirmations, monthCompleted, monthNoShows, totalPatients] = await Promise.all([
        // Today's active schedule
        Appointment.find({
          doctor: doctor._id,
          date: { $gte: todayStart, $lt: todayEnd },
          status: { $nin: ['cancelled', 'rejected', 'rescheduled'] },
        }).countDocuments(),
        // Waiting on reception (not the doctor's job)
        Appointment.countDocuments({
          doctor: doctor._id,
          date: { $gte: todayStart, $lt: todayEnd },
          status: 'confirmed',
        }),
        Appointment.countDocuments({
          doctor: doctor._id,
          date: { $gte: monthStart },
          status: 'completed',
        }),
        Appointment.countDocuments({
          doctor: doctor._id,
          date: { $gte: monthStart },
          status: 'no_show',
        }),
        Appointment.distinct('patient', { doctor: doctor._id }),
      ]);

      // NO financial/revenue figures are exposed to doctors.
      res.json({
        success: true,
        dashboard: {
          role,
          today: {
            totalAppointments: todayQueue,
            awaitingCheckIn: pendingConfirmations,
          },
          thisMonth: {
            completedVisits: monthCompleted,
            noShows: monthNoShows,
          },
          totalUniquePatients: totalPatients.length,
        },
      });
      return;
    }

    /* ---------- RECEPTIONIST / NURSE / STAFF ---------- */
    if (['receptionist', 'nurse'].includes(role)) {
      const dayScope = { date: { $gte: todayStart, $lt: todayEnd } };
      const [
        todayTotal,
        todayPending,
        todayCheckedIn,
        todayWaiting,
        todayCompleted,
        todayNoShow,
        todayCancelled,
        onlineBookingsToday,
        totalPatients,
        activeDoctors,
      ] = await Promise.all([
        Appointment.countDocuments({ ...dayScope, status: { $nin: ['cancelled', 'rejected', 'rescheduled'] } }),
        Appointment.countDocuments({ ...dayScope, status: 'pending' }),
        Appointment.countDocuments({ ...dayScope, status: 'checked_in' }),
        Appointment.countDocuments({ ...dayScope, status: 'in_consultation' }),
        Appointment.countDocuments({ ...dayScope, status: 'completed' }),
        Appointment.countDocuments({ ...dayScope, status: 'no_show' }),
        Appointment.countDocuments({ ...dayScope, status: { $in: ['cancelled', 'rejected'] } }),
        Appointment.countDocuments({ ...dayScope, source: 'online' }),
        Patient.countDocuments(),
        Doctor.countDocuments({ employmentStatus: 'active', isApproved: true }),
      ]);

      res.json({
        success: true,
        dashboard: {
          role,
          today: {
            appointments: todayTotal,
            awaitingApproval: todayPending,
            checkedIn: todayCheckedIn,
            waiting: todayWaiting,
            completed: todayCompleted,
            noShow: todayNoShow,
            cancelled: todayCancelled,
            onlineBookings: onlineBookingsToday,
          },
          totals: {
            patients: totalPatients,
            activeDoctors: activeDoctors,
          },
          // No financial data for reception/nursing roles
        },
      });
      return;
    }

    /* ---------- ADMIN ROLES ---------- */
    const Payment = (await import('../models/Payment')).default;
    const Invoice = (await import('../models/Invoice')).default;
    const [
      todayRevenueAgg,
      monthRevenueAgg,
      monthExpensesAgg,
      unpaidSalariesAgg,
      todayAppointments,
      totalPatients,
      activeDoctors,
      suspendedDoctors,
      activeEmployeesCount,
      monthNewPatients,
      todayCollectionsAgg,
      monthCollectionsAgg,
      invoicedTodayAgg,
      receivablesAgg,
      invoiceStatusCounts,
      collectionsByMethod,
    ] = await Promise.all([
      FinancialTransaction.aggregate([
        { $match: { type: 'revenue', transactionDate: { $gte: todayStart, $lt: todayEnd } } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      FinancialTransaction.aggregate([
        { $match: { type: 'revenue', transactionDate: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      FinancialTransaction.aggregate([
        { $match: { type: 'expense', transactionDate: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Salary.aggregate([
        /* paymentStatus enum is 'pending' | 'paid' */
        { $match: { paymentStatus: 'pending' } },
        { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$netAmount' } } },
      ]),
      Appointment.countDocuments({ date: { $gte: todayStart, $lt: todayEnd }, status: { $nin: ['cancelled', 'rejected', 'rescheduled'] } }),
      Patient.countDocuments(),
      Doctor.countDocuments({ employmentStatus: 'active', isApproved: true }),
      Doctor.countDocuments({ employmentStatus: { $in: ['suspended', 'on_leave'] } }),
      Employee.countDocuments({ employmentStatus: 'active' }),
      Patient.countDocuments({ createdAt: { $gte: monthStart } }),
      /* Cash collected today (collections − reversals) */
      FinancialTransaction.aggregate([
        {
          $match: {
            type: { $in: ['collection', 'collection_reversal'] },
            transactionDate: { $gte: todayStart, $lt: todayEnd },
          },
        },
        { $group: { _id: '$type', total: { $sum: '$amount' } } },
      ]),
      FinancialTransaction.aggregate([
        { $match: { type: { $in: ['collection', 'collection_reversal'] }, transactionDate: { $gte: monthStart } } },
        { $group: { _id: '$type', total: { $sum: '$amount' } } },
      ]),
      Invoice.aggregate([
        { $match: { createdAt: { $gte: todayStart, $lt: todayEnd }, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
      ]),
      /* Outstanding receivables across ALL non-cancelled invoices */
      Invoice.aggregate([
        { $match: { status: { $in: ['issued', 'partially_paid'] } } },
        { $group: { _id: null, outstanding: { $sum: '$balance' }, count: { $sum: 1 } } },
      ]),
      Invoice.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      /* Cash by collection method — completed records only */
      Payment.aggregate([
        { $match: { status: 'completed', receivedAt: { $gte: monthStart } } },
        { $group: { _id: '$method', total: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { total: -1 } },
      ]),
    ]);

    const canSeeFinance = perms.includes('finance.view');
    const netToday =
      (todayCollectionsAgg.find((r) => r._id === 'collection')?.total || 0) -
      (todayCollectionsAgg.find((r) => r._id === 'collection_reversal')?.total || 0);
    const netMonth =
      (monthCollectionsAgg.find((r) => r._id === 'collection')?.total || 0) -
      (monthCollectionsAgg.find((r) => r._id === 'collection_reversal')?.total || 0);
    const statusCount = (s: string) => invoiceStatusCounts.find((r) => r._id === s)?.count || 0;

    res.json({
      success: true,
      dashboard: {
        role,
        finance: canSeeFinance
          ? {
              todayRevenue: todayRevenueAgg[0]?.total || 0,
              monthRevenue: monthRevenueAgg[0]?.total || 0,
              monthExpenses: monthExpensesAgg[0]?.total || 0,
              netThisMonth: (monthRevenueAgg[0]?.total || 0) - (monthExpensesAgg[0]?.total || 0),
              unpaidSalaries: { count: unpaidSalariesAgg[0]?.count || 0, total: unpaidSalariesAgg[0]?.total || 0 },
              /* Cash vs charged — two different accounting concepts */
              todayCollections: Math.round(netToday * 100) / 100,
              monthCollections: Math.round(netMonth * 100) / 100,
              invoicedToday: { amount: invoicedTodayAgg[0]?.total || 0, count: invoicedTodayAgg[0]?.count || 0 },
              outstandingReceivables: Math.round((receivablesAgg[0]?.outstanding || 0) * 100) / 100,
              outstandingCount: receivablesAgg[0]?.count || 0,
              invoicesByStatus: {
                unpaid: statusCount('issued'),
                partiallyPaid: statusCount('partially_paid'),
                paid: statusCount('paid'),
                cancelled: statusCount('cancelled'),
                draft: statusCount('draft'),
              },
              collectionsByMethod: collectionsByMethod.map((r) => ({ method: r._id, total: r.total, count: r.count })),
            }
          : undefined,
        operations: {
          todayAppointments,
          totalPatients,
          monthNewPatients,
          activeDoctors,
          awayDoctors: suspendedDoctors,
          activeEmployees: activeEmployeesCount,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};
