import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import Doctor from '../models/Doctor';
import { AuthRequest, UserRole } from '../types';
import { getPermissionsForRole } from '../constants/permissions';
import { config } from '../config/env';
import { readAuthCookie } from '../utils/cookies';

export function normalizeRole(role: string): UserRole {
  return role as UserRole;
}

export const protect = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    let token: string | undefined;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    /* Browser sessions carry the token in an httpOnly cookie; the bearer header
       stays supported for scripts and non-browser clients. */
    if (!token) token = readAuthCookie(req);

    if (!token) {
      res.status(401).json({ message: 'غير مصرح بالوصول. يرجى تسجيل الدخول' });
      return;
    }

    const decoded = jwt.verify(token, config.jwtSecret) as { id: string; role: string; tv?: number };

    const user = await User.findById(decoded.id).select('+tokenVersion');
    if (!user) {
      res.status(401).json({ message: 'المستخدم غير موجود' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ message: 'تم حظر حسابك. يرجى التواصل مع الإدارة' });
      return;
    }
    /* An account created while SMTP is configured has to confirm its address
       before it can use the API. The few endpoints needed to finish that, plus
       /auth/me and logout, stay reachable. */
    if (user.emailVerified === false) {
      const allowed = ['/api/auth/me', '/api/auth/logout', '/api/auth/verify-email', '/api/auth/resend-verification'];
      const path = (req.originalUrl || '').split('?')[0];
      if (!allowed.includes(path)) {
        res.status(403).json({
          success: false,
          code: 'EMAIL_NOT_VERIFIED',
          message: 'يرجى تأكيد بريدك الإلكتروني أولاً. راجع الرسالة التي وصلتك.',
        });
        return;
      }
    }

    /* Session revocation: logout, password change and password reset bump the
       stored version, so every token minted before that is refused here. */
    if (Number(decoded.tv || 0) !== Number(user.tokenVersion || 0)) {
      res.status(401).json({ message: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول من جديد' });
      return;
    }

    const role = normalizeRole(user.role);
    req.user = {
      id: user._id.toString(),
      role,
      permissions: getPermissionsForRole(role),
    };
    next();
  } catch {
    res.status(401).json({ message: 'غير مصرح بالوصول. توكن غير صالح' });
  }
};

export const authorize = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'غير مصرح بالوصول. يرجى تسجيل الدخول' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ message: 'ليس لديك صلاحية للوصول إلى هذه الصفحة' });
      return;
    }
    next();
  };
};

/**
 * Permission-based authorization middleware — the real security boundary.
 * Usage: requirePermission(PERMISSIONS.APPOINTMENTS_APPROVE)
 * Accepts multiple permissions; by default requires ALL of them.
 */
export const requirePermission = (...required: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !req.user.permissions) {
      res.status(401).json({ message: 'غير مصرح بالوصول. يرجى تسجيل الدخول' });
      return;
    }
    const granted = req.user.permissions;
    const hasAll = required.every((p) => granted.includes(p as any));
    if (!hasAll) {
      res.status(403).json({ message: 'ليس لديك الصلاحية لتنفيذ هذا الإجراء' });
      return;
    }
    next();
  };
};

/** Requires ANY of the given permissions (OR semantics) */
export const requireAnyPermission = (...required: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !req.user.permissions) {
      res.status(401).json({ message: 'غير مصرح بالوصول. يرجى تسجيل الدخول' });
      return;
    }
    const granted = req.user.permissions;
    const hasAny = required.some((p) => granted.includes(p as any));
    if (!hasAny) {
      res.status(403).json({ message: 'ليس لديك الصلاحية لتنفيذ هذا الإجراء' });
      return;
    }
    next();
  };
};

/**
 * Appointment state-machine guard (PUT /appointments/:id/status).
 *
 * One route serves seven transitions and each one belongs to a different
 * permission, so the route cannot carry a single static guard. The mapping
 * lives here, next to the other guards, and reads the requested target from
 * the body: a caller may only ask for a transition their permissions own.
 * The from-status validation stays in services/stateMachine.assertTransition.
 */
const APPOINTMENT_TRANSITION_PERMISSIONS: Record<string, string> = {
  confirmed: 'appointments.approve',
  rejected: 'appointments.reject',
  cancelled: 'appointments.cancel',
  checked_in: 'appointments.checkin',
  no_show: 'appointments.noshow',
  in_consultation: 'appointments.consult',
  completed: 'appointments.consult',
};

export const requireAppointmentTransition = () => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !req.user.permissions) {
      res.status(401).json({ message: 'غير مصرح بالوصول. يرجى تسجيل الدخول' });
      return;
    }
    const target = String((req.body && req.body.status) || '');
    const needed = APPOINTMENT_TRANSITION_PERMISSIONS[target];
    if (!needed) {
      res.status(400).json({ message: 'حالة غير مدعومة' });
      return;
    }
    if (!req.user.permissions.includes(needed as any)) {
      res.status(403).json({ message: 'ليس لديك الصلاحية لتنفيذ هذا الإجراء' });
      return;
    }
    next();
  };
};

/**
 * Identity guard: the caller must have a Doctor profile.
 *
 * A permission says what a role may do; several clinical routes also need the
 * caller to *be* a doctor, and that refusal used to surface from inside the
 * handler (hospital_admin holds medical_records.create but has no Doctor
 * record). Keeping it here makes the rule visible in the route chain; the
 * handler keeps its own lookup because it needs the document, not just the id.
 */
export const requireDoctorProfile = () => {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const doctor = await Doctor.findOne({ user: req.user?.id }).select('_id');
      if (!doctor) {
        res.status(403).json({ message: 'غير مصرح' });
        return;
      }
      (req as any).doctorId = String(doctor._id);
      next();
    } catch (error) {
      next(error);
    }
  };
};
