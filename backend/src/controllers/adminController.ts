import { Response, NextFunction } from 'express';
import User from '../models/User';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Appointment from '../models/Appointment';
import FinancialTransaction from '../models/FinancialTransaction';
import SystemSettings from '../models/SystemSettings';
import { AuthRequest } from '../types';
import { invalidateCache } from '../utils/whatsapp';
import { escapeRegexSafe } from '../utils/helpers';
import { createStaffAccount } from '../services/staffAccountService';

export const getDashboardStats = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const [
      totalUsers,
      totalDoctors,
      totalPatients,
      totalAppointments,
      totalRevenue,
      pendingDoctors,
      monthlyAppointments,
      recentAppointments,
    ] = await Promise.all([
      User.countDocuments(),
      Doctor.countDocuments(),
      Patient.countDocuments(),
      Appointment.countDocuments(),
      FinancialTransaction.aggregate([
        { $match: { type: 'revenue' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Doctor.countDocuments({ isApproved: false }),
      Appointment.aggregate([
        {
          $group: {
            _id: { $month: '$date' },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Appointment.find()
        .populate({
          path: 'doctor',
          populate: { path: 'user', select: 'name' },
        })
        .populate({
          path: 'patient',
          populate: { path: 'user', select: 'name' },
        })
        .sort({ createdAt: -1 })
        .limit(10),
    ]);

    const popularSpecialties = await Doctor.aggregate([
      { $group: { _id: '$specialty', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);

    res.json({
      success: true,
      stats: {
        totalUsers,
        totalDoctors,
        totalPatients,
        totalAppointments,
        totalRevenue: totalRevenue[0]?.total || 0,
        pendingDoctors,
        monthlyAppointments,
        popularSpecialties,
        recentAppointments,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const manageDoctors = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '20', status } = req.query;
    const query: any = {};
    if (status === 'pending') query.isApproved = false;
    else if (status === 'approved') query.isApproved = true;

    const pageNum = Number(page);
    const limitNum = Number(limit);

    const doctors = await Doctor.find(query)
      .populate('user', 'name email avatar phone isActive createdAt')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await Doctor.countDocuments(query);

    res.json({
      success: true,
      doctors,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

/* verifyDoctor workflow retired: doctors are provisioned by hospital admins
   via /api/doctors-admin (no self-registration). */

export const toggleUserStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    if (user.role === 'hospital_admin') {
      res.status(403).json({ message: 'لا يمكن تعطيل حساب المشرف' });
      return;
    }

    /* Atomic flip — sequential toggles can't lose updates */
    const updated = await User.findByIdAndUpdate(
      req.params.id,
      [{ $set: { isActive: { $not: '$isActive' } } }],
      { new: true }
    );

    res.json({
      success: true,
      message: `تم ${updated?.isActive ? 'تفعيل' : 'تعطيل'} الحساب بنجاح`,
    });
  } catch (error) {
    next(error);
  }
};

export const getPatients = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '20' } = req.query;
    const pageNum = Number(page);
    const limitNum = Number(limit);

    const patients = await Patient.find()
      .populate('user', 'name email avatar phone isActive createdAt')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await Patient.countDocuments();

    res.json({
      success: true,
      patients,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};


export const getAllUsers = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '50', role, search } = req.query;
    const pageNum = Number(page);
    const limitNum = Number(limit);
    const query: any = {};
    const allowedRoles = ['patient', 'doctor', 'hospital_admin', 'accountant', 'receptionist', 'nurse', 'pharmacist', 'lab_technician', 'radiology_technician', 'inventory_manager', 'procurement_officer', 'insurance_officer', 'cashier'];
    if (role && allowedRoles.includes(String(role))) query.role = String(role);
    if (search) query.name = { $regex: escapeRegexSafe(String(search).slice(0, 120)), $options: 'i' };

    const users = await User.find(query)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await User.countDocuments(query);

    /* Doctor accounts created from this screen start with an empty profile; the
       list flags them so the admin can see what is still to be filled in. */
    const doctorUserIds = users.filter((u) => u.role === 'doctor').map((u) => u._id);
    const doctorByUser = new Map<string, { specialty?: string; department?: unknown }>();
    if (doctorUserIds.length > 0) {
      const doctors = await Doctor.find({ user: { $in: doctorUserIds } }).select('user specialty department');
      for (const doc of doctors) doctorByUser.set(String(doc.user), doc.toObject() as never);
    }

    res.json({
      success: true,
      users: users.map((u) => {
        const plain = u.toObject() as unknown as Record<string, unknown>;
        if (u.role === 'doctor') {
          const profile = doctorByUser.get(String(u._id));
          plain.doctorProfileIncomplete = !profile || !String(profile.specialty || '').trim();
        }
        return plain;
      }),
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

/* POST /api/admin/users — the hospital admin creates a login for any staff role.
   The service owns validation and the employee/doctor side records. */
export const createUser = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const created = await createStaffAccount(req, req.body || {});
    res.status(201).json({
      success: true,
      message: 'تم إنشاء حساب المستخدم بنجاح',
      ...created,
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminAnalytics = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const [appointmentStats, doctorStats, userStats] = await Promise.all([
      Appointment.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            revenue: { $sum: '$amount' },
          },
        },
      ]),
      Doctor.aggregate([
        {
          $group: {
            _id: '$specialty',
            count: { $sum: 1 },
            avgRating: { $avg: '$rating' },
          },
        },
        { $sort: { count: -1 } },
      ]),
      User.aggregate([
        {
          $group: {
            _id: { $month: '$createdAt' },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    res.json({
      success: true,
      analytics: { appointmentStats, doctorStats, userStats },
    });
  } catch (error) {
    next(error);
  }
};

export const getSystemSettings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    let settings = await SystemSettings.findOne().sort({ updatedAt: -1 });
    if (!settings) {
      settings = await SystemSettings.create({ whatsappNumber: '' });
    }
    res.json({ success: true, settings });
  } catch (error) {
    next(error);
  }
};

export const updateSystemSettings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { whatsappNumber, whatsappBusinessId, whatsappToken } = req.body;
    let settings = await SystemSettings.findOne().sort({ updatedAt: -1 });
    if (!settings) {
      settings = new SystemSettings();
    }
    if (whatsappNumber !== undefined) settings.whatsappNumber = whatsappNumber;
    if (whatsappBusinessId !== undefined) settings.whatsappBusinessId = whatsappBusinessId;
    if (whatsappToken !== undefined) settings.whatsappToken = whatsappToken;
    settings.updatedBy = req.user?.id as any;
    settings.updatedAt = new Date();
    await settings.save();

    invalidateCache();

    res.json({ success: true, message: 'تم تحديث الإعدادات بنجاح', settings });
  } catch (error) {
    next(error);
  }
};
