import { Response, NextFunction } from 'express';
import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { OAuth2Client } from 'google-auth-library';
import generateToken from '../utils/generateToken';
import { AuthRequest } from '../types';
import { getPermissionsForRole } from '../constants/permissions';
import { logAudit } from '../services/auditService';

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET || undefined,
);

/**
 * PUBLIC REGISTRATION = PATIENTS ONLY.
 * Doctors and staff accounts are created exclusively by the Hospital Admin.
 */
export const register = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, email, password, phone } = req.body;

    if (!name || !email || !password) {
      res.status(400).json({ message: 'الاسم والبريد وكلمة المرور مطلوبة' });
      return;
    }
    if (String(password).length < 6) {
      res.status(400).json({ message: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
      return;
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res.status(400).json({ message: 'البريد الإلكتروني مسجل مسبقاً' });
      return;
    }

    /* Phone is the hospital's primary identity key — block online
       registration on a number that already belongs to a walk-in record.
       Match on the last 9 digits to tolerate +20/0 prefixes. */
    const phoneDigits = phone ? String(phone).replace(/\D/g, '') : '';
    if (phoneDigits.length >= 9) {
      const tail = phoneDigits.slice(-9);
      const phoneOwner = await User.findOne({ phone: { $regex: `${tail}$` } });
      if (phoneOwner) {
        res.status(409).json({ message: 'رقم الهاتف مسجل مسبقاً في النظام — يرجى تسجيل الدخول أو مراجعة الاستقبال' });
        return;
      }
    }

    // Role is ALWAYS patient for public registration
    const user = await User.create({ name, email, password, role: 'patient', phone });

    await Patient.create({ user: user._id, source: 'self_registration' });

    const token = generateToken(user._id.toString(), user.role);

    res.status(201).json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        phone: user.phone,
        permissions: [],
      },
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+password');
    if (!user || !user.password || !(await user.comparePassword(password))) {
      await logAudit(req, { action: 'auth.login_failed', resource: 'User', metadata: { email } });
      res.status(401).json({ message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ message: 'تم تعطيل الحساب. يرجى التواصل مع الإدارة' });
      return;
    }

    if (user.role === 'doctor') {
      const doctor = await Doctor.findOne({ user: user._id }).select('employmentStatus isApproved');
      if (!doctor) {
        res.status(403).json({ message: 'حساب الطبيب غير مكتمل. يرجى التواصل مع الإدارة' });
        return;
      }
      if (['terminated', 'suspended'].includes(doctor.employmentStatus as string)) {
        res.status(403).json({ message: 'تم إيقاف حسابك. يرجى التواصل مع الإدارة' });
        return;
      }
    }

    const token = generateToken(user._id.toString(), user.role);

    await logAudit(req, { action: 'auth.login', resource: 'User', resourceId: user._id.toString() });

    res.json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        phone: user.phone,
        permissions: getPermissionsForRole(user.role),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const googleAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { credential } = req.body;

    if (!credential || typeof credential !== 'string') {
      res.status(400).json({ message: 'بيانات اعتماد Google مطلوبة' });
      return;
    }

    let ticket;
    try {
      ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
    } catch {
      /* a bad or unverifiable token is a client error, not a server error */
      res.status(400).json({ message: 'رمز Google غير صالح' });
      return;
    }

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      res.status(400).json({ message: 'فشل التحقق من Google' });
      return;
    }

    let user = await User.findOne({ email: payload.email });

    if (user) {
      if (!user.isActive) {
        res.status(403).json({ message: 'تم تعطيل الحساب. يرجى التواصل مع الإدارة' });
        return;
      }
      if (user.role === 'doctor') {
        const doctor = await Doctor.findOne({ user: user._id }).select('employmentStatus');
        if (!doctor || ['terminated', 'suspended'].includes(doctor.employmentStatus as string)) {
          res.status(403).json({ message: 'حساب الطبيب غير متاح. يرجى التواصل مع الإدارة' });
          return;
        }
      }
      // Existing staff/admin accounts may also use Google login if emails match
    } else {
      // Google sign-up creates PATIENTS ONLY
      user = await User.create({
        name: payload.name || 'مستخدم جديد',
        email: payload.email,
        avatar: payload.picture,
        googleId: payload.sub,
        isVerified: true,
        role: 'patient',
      });

      await Patient.create({ user: user._id, source: 'self_registration' });
    }

    const token = generateToken(user._id.toString(), user.role);

    res.json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        phone: user.phone,
        permissions: getPermissionsForRole(user.role),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findById(req.user?.id);
    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    let profile = null;
    if (user.role === 'doctor') {
      profile = await Doctor.findOne({ user: user._id }).populate('user', '-password');
    } else if (user.role === 'patient') {
      profile = await Patient.findOne({ user: user._id }).populate('user', '-password');
    }

    res.json({
      success: true,
      user: {
        ...user.toObject(),
        permissions: getPermissionsForRole(user.role),
      },
      profile,
    });
  } catch (error) {
    next(error);
  }
};

export const updateProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, phone, currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user?.id);

    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    if (name) user.name = name;
    if (phone) user.phone = phone;
    if (req.file) user.avatar = (req.file as any).path;

    if (currentPassword && newPassword) {
      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        res.status(400).json({ message: 'كلمة المرور الحالية غير صحيحة' });
        return;
      }
      user.password = newPassword;
    }

    await user.save();

    res.json({ success: true, user });
  } catch (error) {
    next(error);
  }
};
