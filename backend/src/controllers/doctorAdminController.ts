import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import User from '../models/User';
import Doctor from '../models/Doctor';
import Department from '../models/Department';
import Specialty from '../models/Specialty';
import Branch from '../models/Branch';
import DoctorSchedule, { IScheduleDay } from '../models/DoctorSchedule';
import ScheduleException from '../models/ScheduleException';
import Appointment from '../models/Appointment';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/* ============ DOCTOR CRUD (Hospital Admin) ============ */

export const getDoctorsAdmin = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '20', department, specialty, branch, status, search } = req.query;
    const query: any = {};
    if (department) query.department = department;
    if (specialty) query.specialtyRef = specialty;
    if (branch) query.branch = branch;
    if (status === 'active') {
      query.employmentStatus = { $ne: 'terminated' };
      query.isApproved = true;
    } else if (status === 'inactive') query.employmentStatus = 'terminated';
    else if (status === 'suspended') query.employmentStatus = 'suspended';
    else if (status === 'pending_setup') query.isApproved = false;

    const pageNum = Number(page);
    const limitNum = Number(limit);

    let doctorQuery = Doctor.find(query).populate('user', 'name email avatar phone isActive createdAt');

    if (search) {
      const matchingUsers = await User.find({
        $or: [
          { name: { $regex: escapeRegex(search as string), $options: 'i' } },
          { email: { $regex: escapeRegex(search as string), $options: 'i' } },
        ],
      }).select('_id');
      const userIds = matchingUsers.map((u) => u._id);
      query.$or = [{ user: { $in: userIds } }, { specialty: { $regex: escapeRegex(search as string), $options: 'i' } }];
      doctorQuery = Doctor.find(query).populate('user', 'name email avatar phone isActive createdAt');
    }

    const [doctors, total] = await Promise.all([
      doctorQuery
        .populate('department', 'name')
        .populate('specialtyRef', 'name')
        .populate('branch', 'name')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Doctor.countDocuments(query),
    ]);

    res.json({
      success: true,
      doctors,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const createDoctor = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const {
      name,
      email,
      password,
      phone,
      gender,
      specialty, // legacy string display name
      specialtyRef,
      department,
      branch,
      qualifications,
      certifications,
      experience,
      bio,
      clinicLocation,
      consultationFee,
      slotDuration,
    } = req.body;

    if (!name || !email || !password) {
      res.status(400).json({ message: 'الاسم والبريد وكلمة المرور مطلوبة' });
      return;
    }
    if (String(password).length < 6) {
      res.status(400).json({ message: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
      return;
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      res.status(400).json({ message: 'البريد الإلكتروني مسجل مسبقاً' });
      return;
    }

    // Validate references
    if (specialtyRef && !(await Specialty.findById(specialtyRef))) {
      res.status(400).json({ message: 'التخصص غير موجود' });
      return;
    }
    if (department && !(await Department.findById(department))) {
      res.status(400).json({ message: 'القسم غير موجود' });
      return;
    }
    if (branch && !(await Branch.findById(branch))) {
      res.status(400).json({ message: 'الفرع غير موجود' });
      return;
    }

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role: 'doctor',
      phone,
      isVerified: true,
      isActive: true,
    });

    const doctor = await Doctor.create({
      user: user._id,
      specialty: specialty || '',
      specialtyRef: specialtyRef || undefined,
      department: department || undefined,
      branch: branch || undefined,
      gender: gender || 'male',
      qualifications: Array.isArray(qualifications) ? qualifications : [],
      certifications: Array.isArray(certifications) ? certifications : [],
      experience: Number(experience) || 0,
      bio: bio || '',
      clinicLocation: clinicLocation || '',
      consultationFee: Number(consultationFee) || 0,
      slotDuration: Number(slotDuration) || 30,
      employmentStatus: 'active',
      isApproved: true, // created by admin => active immediately; no self-registration gate
      createdBy: req.user?.id,
    });

    // Create empty schedule template
    await DoctorSchedule.create({
      doctor: doctor._id,
      slotDuration: Number(slotDuration) || 30,
      createdBy: req.user?.id,
    });

    await logAudit(req, {
      action: 'doctors.create',
      resource: 'Doctor',
      resourceId: doctor._id.toString(),
      metadata: { name, email },
    });

    res.status(201).json({
      success: true,
      message: 'تم إنشاء حساب الطبيب بنجاح',
      doctor: await Doctor.findById(doctor._id).populate('user', 'name email avatar'),
    });
  } catch (error) {
    next(error);
  }
};

export const updateDoctor = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const doctorFields = [
      'specialty',
      'specialtyRef',
      'department',
      'branch',
      'gender',
      'qualifications',
      'certifications',
      'experience',
      'bio',
      'clinicLocation',
      'consultationFee',
      'slotDuration',
    ];
    for (const field of doctorFields) {
      if (req.body[field] !== undefined) (doctor as any)[field] = req.body[field];
    }

    await doctor.save();

    // Optional user-level updates
    const userUpdates: any = {};
    if (req.body.name !== undefined) userUpdates.name = req.body.name;
    if (req.body.phone !== undefined) userUpdates.phone = req.body.phone;
    if (Object.keys(userUpdates).length > 0) {
      await User.findByIdAndUpdate(doctor.user, userUpdates);
    }

    await logAudit(req, { action: 'doctors.update', resource: 'Doctor', resourceId: doctor._id.toString() });

    const updated = await Doctor.findById(doctor._id)
      .populate('user', 'name email avatar phone isActive')
      .populate('department', 'name')
      .populate('specialtyRef', 'name')
      .populate('branch', 'name');

    res.json({ success: true, doctor: updated });
  } catch (error) {
    next(error);
  }
};

export const setDoctorStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status } = req.body; // active | suspended | on_leave | terminated
    if (!['active', 'suspended', 'on_leave', 'terminated'].includes(status)) {
      res.status(400).json({ message: 'حالة غير صحيحة' });
      return;
    }

    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    doctor.employmentStatus = status;
    doctor.isApproved = status !== 'terminated';
    await doctor.save();

    // Suspend/terminate also disables login
    if (['suspended', 'terminated'].includes(status)) {
      await User.findByIdAndUpdate(doctor.user, { isActive: status === 'suspended' ? false : true });
    } else if (status === 'active') {
      await User.findByIdAndUpdate(doctor.user, { isActive: true });
    }

    await logAudit(req, {
      action: `doctors.${status}`,
      resource: 'Doctor',
      resourceId: doctor._id.toString(),
    });

    res.json({ success: true, message: 'تم تحديث حالة الطبيب', employmentStatus: doctor.employmentStatus });
  } catch (error) {
    next(error);
  }
};

/* ============ DOCTOR SCHEDULE MANAGEMENT ============ */

export const getDoctorSchedule = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctorId = req.params.doctorId;
    let schedule = await DoctorSchedule.findOne({ doctor: doctorId });

    if (!schedule) {
      schedule = await DoctorSchedule.create({ doctor: doctorId, createdBy: req.user?.id });
    }

    res.json({ success: true, schedule });
  } catch (error) {
    next(error);
  }
};

export const upsertDoctorSchedule = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { days, slotDuration } = req.body;

    if (!Array.isArray(days) || days.length !== 7) {
      res.status(400).json({ message: 'يجب إرسال جدول الأيام السبعة كاملاً' });
      return;
    }

    // Validate structure & overlaps
    for (const day of days as IScheduleDay[]) {
      if (!DAY_NAMES.includes(day.day)) {
        res.status(400).json({ message: `يوم غير صحيح: ${day.day}` });
        return;
      }
      if (day.isWorking) {
        if (!day.periods?.length) {
          res.status(400).json({ message: `يجب تحديد فترة عمل واحدة على الأقل ليوم ${day.day}` });
          return;
        }
        for (const p of day.periods) {
          if (toMinutes(p.start) >= toMinutes(p.end)) {
            res.status(400).json({ message: `وقت البداية يجب أن يكون قبل النهاية في ${day.day}` });
            return;
          }
        }
        for (const b of day.breaks || []) {
          if (toMinutes(b.start) >= toMinutes(b.end)) {
            res.status(400).json({ message: `وقت الراحة غير صحيح في ${day.day}` });
            return;
          }
        }
      }
    }

    const doctorId = req.params.doctorId;
    const existing = await DoctorSchedule.findOne({ doctor: doctorId });

    let schedule;
    if (existing) {
      existing.days = days;
      if (slotDuration !== undefined) {
        if (slotDuration < 5 || slotDuration > 240) {
          res.status(400).json({ message: 'مدة الكشف يجب أن تكون بين 5 و 240 دقيقة' });
          return;
        }
        existing.slotDuration = slotDuration;
      }
      schedule = await existing.save();
    } else {
      schedule = await DoctorSchedule.create({ doctor: doctorId, days, slotDuration, createdBy: req.user?.id });
    }

    // Mirror slotDuration to legacy field for consistency
    await Doctor.findByIdAndUpdate(doctorId, { slotDuration: schedule.slotDuration });

    await logAudit(req, { action: 'doctors.schedule.update', resource: 'DoctorSchedule', resourceId: String(schedule._id) });

    res.json({ success: true, schedule });
  } catch (error) {
    next(error);
  }
};

/* ============ LEAVE / EXCEPTIONS MANAGEMENT ============ */

export const getLeaveList = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, type, upcoming } = req.query;
    const query: any = {};
    if (doctorId) query.doctor = doctorId;
    if (type) query.type = type;
    if (upcoming === 'true') query.endDate = { $gte: new Date() };

    const leaves = await ScheduleException.find(query)
      .populate('doctor', 'specialty')
      .sort({ startDate: 1 })
      .limit(200);

    res.json({ success: true, leaves });
  } catch (error) {
    next(error);
  }
};

export const createLeave = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, type, startDate, endDate, isAllDay, periods, reason } = req.body;

    if (!doctorId || !startDate || !endDate) {
      res.status(400).json({ message: 'الطبيب وتاريخ البداية والنهاية مطلوبة' });
      return;
    }
    if (!(await Doctor.findById(doctorId))) {
      res.status(400).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (end < start) {
      res.status(400).json({ message: 'تاريخ النهاية يجب أن يكون بعد البداية' });
      return;
    }

    const exception = await ScheduleException.create({
      doctor: doctorId,
      type,
      startDate: startOfDay(start),
      endDate: startOfDay(end),
      isAllDay: isAllDay !== false,
      periods,
      reason,
      createdBy: req.user?.id,
    });

    // Identify affected future appointments — present them, never delete silently.
    const now = new Date();
    const rangeStart = startOfDay(start) > now ? startOfDay(start) : now;
    const affectedAppointments = await Appointment.find({
      doctor: doctorId,
      date: { $gte: rangeStart, $lte: endOfDay(end) },
      status: { $nin: ['cancelled', 'rejected', 'completed', 'rescheduled'] },
    })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name phone' } })
      .select('date startTime endTime patient status source reason queueNumber')
      .sort({ date: 1, startTime: 1 });

    await logAudit(req, {
      action: 'doctors.leave.create',
      resource: 'ScheduleException',
      resourceId: String(exception._id),
      metadata: { doctorId, type, affectedCount: affectedAppointments.length },
    });

    res.status(201).json({
      success: true,
      message:
        affectedAppointments.length > 0
          ? `تم إنشاء الإجازة. هناك ${affectedAppointments.length} موعد متأثر يحتاج معالجة من الاستقبال`
          : 'تم إنشاء الإجازة بنجاح',
      exception,
      affectedAppointments,
    });
  } catch (error) {
    next(error);
  }
};

export const cancelLeave = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const exception = await ScheduleException.findByIdAndDelete(req.params.id);
    if (!exception) {
      res.status(404).json({ message: 'الإجازة غير موجودة' });
      return;
    }
    await logAudit(req, {
      action: 'doctors.leave.cancel',
      resource: 'ScheduleException',
      resourceId: req.params.id,
    });
    res.json({ success: true, message: 'تم حذف الإجازة' });
  } catch (error) {
    next(error);
  }
};

/* helpers */

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function endOfDay(d: Date): Date {
  const s = startOfDay(d);
  s.setDate(s.getDate() + 1);
  return new Date(s.getTime() - 1);
}
