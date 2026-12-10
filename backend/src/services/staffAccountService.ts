import mongoose from 'mongoose';
import User, { UserRoleValue } from '../models/User';
import Employee from '../models/Employee';
import Doctor from '../models/Doctor';
import DoctorSchedule from '../models/DoctorSchedule';
import { nextEmployeeNumber } from './counterService';
import { AppError } from './invoiceService';
import { logAudit } from './auditService';
import type { AuthRequest } from '../types';

/* Staff account provisioning.

   Before this, a login for most roles could only come from the seed: the HR
   employee screen created accounts for receptionist/nurse/accountant only, and
   doctors had a separate screen. The hospital admin now creates a login for any
   staff role from /admin/users, and this service keeps the side records the rest
   of the app assumes exist:
     - an Employee row, so /my-hr (attendance, leave, payroll self-service) works
     - for doctors, the Doctor profile + empty schedule template, so the doctor
       dashboard and the booking engine have something to attach to

   Patient accounts stay on registration and are deliberately not creatable here. */

export const STAFF_ACCOUNT_ROLES = [
  'hospital_admin',
  'doctor',
  'nurse',
  'receptionist',
  'accountant',
  'cashier',
  'pharmacist',
  'lab_technician',
  'radiology_technician',
  'insurance_officer',
  'inventory_manager',
  'procurement_officer',
] as const;

export type StaffAccountRole = (typeof STAFF_ACCOUNT_ROLES)[number];

export interface CreateStaffAccountInput {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  phone?: unknown;
  role?: unknown;
}

export interface CreatedStaffAccount {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    phone?: string;
    isActive: boolean;
  };
  employeeCode?: string;
  doctorProfile: boolean;
}

const EMAIL_RE = /^\S+@\S+\.\S+$/;

export async function createStaffAccount(
  req: AuthRequest,
  input: CreateStaffAccountInput
): Promise<CreatedStaffAccount> {
  const name = String(input.name ?? '').trim();
  const email = String(input.email ?? '').trim().toLowerCase();
  const password = String(input.password ?? '');
  const phone = input.phone === undefined || input.phone === null ? '' : String(input.phone).trim();
  const role = String(input.role ?? '').trim() as StaffAccountRole;

  if (name.length < 2 || name.length > 100) {
    throw new AppError(400, 'اسم المستخدم يجب أن يكون بين حرفين و100 حرف', 'STAFF_NAME_INVALID');
  }
  if (!EMAIL_RE.test(email)) {
    throw new AppError(400, 'يرجى إدخال بريد إلكتروني صحيح', 'STAFF_EMAIL_INVALID');
  }
  if (password.length < 6 || password.length > 72) {
    throw new AppError(400, 'كلمة المرور يجب أن تكون بين 6 و72 حرفًا', 'STAFF_PASSWORD_INVALID');
  }
  if (!(STAFF_ACCOUNT_ROLES as readonly string[]).includes(role)) {
    throw new AppError(400, 'الدور المحدد غير صالح لإنشاء حساب موظف', 'STAFF_ROLE_INVALID');
  }

  if (await User.findOne({ email })) {
    throw new AppError(409, 'البريد الإلكتروني مسجل مسبقاً', 'STAFF_EMAIL_CONFLICT');
  }

  const user = await User.create({
    name,
    email,
    password,
    role: role as UserRoleValue,
    ...(phone ? { phone } : {}),
    isVerified: true,
    isActive: true,
  });

  let employeeCode: string | undefined;
  let doctorProfile = false;
  try {
    employeeCode = await nextEmployeeNumber();
    await Employee.create({
      user: user._id as mongoose.Types.ObjectId,
      employeeCode,
      name,
      email,
      ...(phone ? { phone } : {}),
      joiningDate: new Date(),
      employmentStatus: 'active',
      contractType: 'full_time',
      createdBy: req.user?.id as unknown as mongoose.Types.ObjectId,
      notes: 'أُنشئ مع حساب الدخول من شاشة المستخدمين',
    });

    if (role === 'doctor') {
      /* A doctor login without its profile has no queue, no schedule and no
         dashboard, so the minimal profile is created here and the admin fills
         in specialty, department and working hours from /admin/doctors. */
      await ensureDoctorProfile(user._id as mongoose.Types.ObjectId, req.user?.id);
      doctorProfile = true;
    }
  } catch (err) {
    /* A half-provisioned account is worse than none: roll everything back. */
    await Employee.deleteMany({ user: user._id }).catch(() => {});
    const doctor = await Doctor.findOne({ user: user._id }).catch(() => null);
    if (doctor) {
      await DoctorSchedule.deleteMany({ doctor: doctor._id }).catch(() => {});
      await Doctor.deleteOne({ _id: doctor._id }).catch(() => {});
    }
    await User.deleteOne({ _id: user._id }).catch(() => {});
    throw err;
  }

  await logAudit(req, {
    action: 'users.staff_account_created',
    resource: 'User',
    resourceId: String(user._id),
    metadata: { role, employeeCode, email, doctorProfile },
  });

  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      ...(user.phone ? { phone: user.phone } : {}),
      isActive: user.isActive,
    },
    employeeCode,
    doctorProfile,
  };
}

/* Doctor accounts carry two side records; kept in one place so any caller
   shares one definition of "a usable doctor login". */
export async function ensureDoctorProfile(
  userId: mongoose.Types.ObjectId | string,
  createdBy?: string,
  defaults: { specialty?: string; slotDuration?: number } = {}
) {
  const existing = await Doctor.findOne({ user: userId });
  if (existing) return existing;
  const doctor = await Doctor.create({
    user: userId,
    specialty: defaults.specialty || '',
    gender: 'male',
    employmentStatus: 'active',
    isApproved: true,
    slotDuration: Number(defaults.slotDuration) || 30,
    createdBy,
  });
  await DoctorSchedule.create({
    doctor: doctor._id,
    slotDuration: Number(defaults.slotDuration) || 30,
    createdBy,
  });
  return doctor;
}
