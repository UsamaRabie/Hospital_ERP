import { Response, NextFunction } from 'express';
import crypto from 'crypto';
import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { OAuth2Client } from 'google-auth-library';
import generateToken from '../utils/generateToken';
import { setAuthCookie, clearAuthCookie } from '../utils/cookies';
import { issueCsrfToken, clearCsrfToken } from '../middleware/csrf';
import { isMailConfigured } from '../config/nodemailer';
import { AuthRequest } from '../types';
import { getPermissionsForRole } from '../constants/permissions';
import { logAudit } from '../services/auditService';
import { sendEmail } from '../config/nodemailer';
import { config } from '../config/env';
import { passwordPolicyError } from '../utils/passwordPolicy';
import { logger } from '../utils/logger';

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET || undefined,
);

/* ── Registration must not tell anyone whether an address is already in use.
   A new address and an existing one get the same body, and the owner of an
   existing address is told by email instead. ───────────────────────────── */
const NEUTRAL_REGISTER_MESSAGE =
  'لو البيانات دي جديدة، تم إنشاء الحساب. يمكنك تسجيل الدخول للمتابعة.';

/* ── Brute-force lockout, per account (the IP limiter alone is not enough) ── */
const LOCK_THRESHOLD = 10;
const LOCK_MINUTES = 15;
const RESET_TOKEN_TTL_MINUTES = 30;

function hashResetToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function userTokenVersion(user: { tokenVersion?: unknown }): number {
  const v = Number(user?.tokenVersion);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

async function sendExistingAccountNotice(email: string | undefined): Promise<void> {
  if (!email) return;
  try {
    await sendEmail(
      email,
      'لديك حساب بالفعل',
      '<p>وصلنا طلب لتسجيل حساب جديد بنفس البريد، لكن الحساب موجود بالفعل.</p>' +
        '<p>لو أنت اللي حاولت التسجيل، سجّل الدخول بكلمة المرور الحالية، أو استخدم «نسيت كلمة المرور».</p>' +
        '<p>لو مش أنت، تجاهل الرسالة.</p>'
    );
  } catch (error) {
    logger.error('[AUTH] existing-account notice failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

async function sendVerificationEmail(email: string, rawToken: string): Promise<void> {
  const link = `${config.frontendUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const sent = await sendEmail(
    email,
    'تأكيد البريد الإلكتروني',
    '<p>أهلاً بك.</p>' +
      '<p>لتأكيد بريدك الإلكتروني اضغط الرابط التالي (صالح 24 ساعة):</p>' +
      `<p><a href="${link}">تأكيد البريد</a></p>` +
      '<p>لو لم تنشئ حساباً، تجاهل هذه الرسالة.</p>'
  );
  if (!sent) {
    logger.error('[AUTH] verification email could not be sent', { email });
  }
}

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

    /* Policy failures are safe to report: they say nothing about the address. */
    const policy = passwordPolicyError(password);
    if (policy) {
      res.status(400).json({ message: policy });
      return;
    }

    const existingUser = await User.findOne({ email }).select('_id email');

    /* Phone is the hospital's primary identity key — a walk-in record may own
       this number already. Match on the last 9 digits to tolerate +20/0
       prefixes. Either way the answer is the neutral one. */
    const phoneDigits = phone ? String(phone).replace(/\D/g, '') : '';
    let phoneOwner: { _id: unknown; email?: string } | null = null;
    if (phoneDigits.length >= 9) {
      const tail = phoneDigits.slice(-9);
      phoneOwner = await User.findOne({ phone: { $regex: `${tail}$` } }).select('_id email');
    }

    if (existingUser || phoneOwner) {
      const target = existingUser || phoneOwner;
      const accountEmail = (target as { email?: string } | null)?.email;
      await sendExistingAccountNotice(accountEmail);
      await logAudit(req, {
        action: 'auth.register_duplicate',
        resource: 'User',
        metadata: { via: existingUser ? 'email' : 'phone' },
      });
      res.status(201).json({ success: true, message: NEUTRAL_REGISTER_MESSAGE });
      return;
    }

    // Role is ALWAYS patient for public registration
    const user = await User.create({ name, email, password, role: 'patient', phone });

    /* Address confirmation is enforced only where mail can actually be sent.
       Without SMTP (a dev machine) the account is usable at once — otherwise
       nobody could ever finish signing up. */
    if (isMailConfigured()) {
      const rawVerification = crypto.randomBytes(32).toString('hex');
      user.emailVerified = false;
      user.emailVerificationTokenHash = hashResetToken(rawVerification);
      user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await user.save();
      await sendVerificationEmail(user.email, rawVerification);
    } else {
      logger.warn('[AUTH] SMTP not configured — new account created without email verification', {
        email: user.email,
      });
    }

    await Patient.create({ user: user._id, source: 'self_registration' });

    await logAudit(req, {
      action: 'auth.register',
      resource: 'User',
      resourceId: user._id.toString(),
    });

    res.status(201).json({ success: true, message: NEUTRAL_REGISTER_MESSAGE });
  } catch (error) {
    next(error);
  }
};

export const login = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select(
      '+password +tokenVersion +failedLoginAttempts +lockUntil'
    );

    /* Locked accounts answer exactly like a wrong password: the lock is a
       defence, not a channel that confirms the address exists. */
    if (user?.lockUntil && user.lockUntil.getTime() > Date.now()) {
      await logAudit(req, { action: 'auth.login_locked', resource: 'User', resourceId: user._id.toString() });
      res.status(401).json({ message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
      return;
    }

    if (!user || !user.password || !(await user.comparePassword(password))) {
      if (user) {
        const attempts = Number(user.failedLoginAttempts || 0) + 1;
        const update: Record<string, unknown> = { failedLoginAttempts: attempts };
        if (attempts >= LOCK_THRESHOLD) {
          update.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
          update.failedLoginAttempts = 0;
        }
        await User.updateOne({ _id: user._id }, { $set: update });
      }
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

    if (user.emailVerified === false) {
      await logAudit(req, { action: 'auth.login_unverified', resource: 'User', resourceId: user._id.toString() });
      res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'يرجى تأكيد بريدك الإلكتروني أولاً. راجع الرسالة التي وصلتك أو اطلب رسالة جديدة.',
      });
      return;
    }

    if (Number(user.failedLoginAttempts || 0) > 0 || user.lockUntil) {
      await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0 }, $unset: { lockUntil: 1 } });
    }

    const token = generateToken(user._id.toString(), user.role, userTokenVersion(user));
    setAuthCookie(res, token);
    issueCsrfToken(res);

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

    let user = await User.findOne({ email: payload.email }).select('+tokenVersion');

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

    const token = generateToken(user._id.toString(), user.role, userTokenVersion(user));
    setAuthCookie(res, token);
    issueCsrfToken(res);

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
    /* password + tokenVersion are select:false — ask for them explicitly, or the
       "current password" check below compares against undefined and fails for
       every user (the bug this line fixes). */
    const user = await User.findById(req.user?.id).select('+password +tokenVersion');

    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    if (name) user.name = name;
    if (phone !== undefined) user.phone = phone;
    if (req.file) user.avatar = (req.file as any).path;

    let issuedToken: string | undefined;

    if (newPassword) {
      if (!currentPassword) {
        res.status(400).json({ message: 'كلمة المرور الحالية مطلوبة لتغيير كلمة المرور' });
        return;
      }
      const policy = passwordPolicyError(newPassword);
      if (policy) {
        res.status(400).json({ message: policy });
        return;
      }
      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        res.status(400).json({ message: 'كلمة المرور الحالية غير صحيحة' });
        return;
      }
      user.password = newPassword;
      /* Every token issued before this moment stops working: a password change
         ends the sessions that were opened with the old one. */
      user.tokenVersion = userTokenVersion(user) + 1;
    }

    await user.save();

    if (newPassword) {
      issuedToken = generateToken(user._id.toString(), user.role, userTokenVersion(user));
      setAuthCookie(res, issuedToken);
      issueCsrfToken(res);
      await logAudit(req, {
        action: 'auth.password_changed',
        resource: 'User',
        resourceId: user._id.toString(),
      });
    }

    res.json({ success: true, user, ...(issuedToken ? { token: issuedToken } : {}) });
  } catch (error) {
    next(error);
  }
};

/* ── Password reset by email ─────────────────────────────────────────────── */
export const forgotPassword = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (email) {
      const user = await User.findOne({ email });
      if (user && user.isActive) {
        const rawToken = crypto.randomBytes(32).toString('hex');
        user.resetPasswordTokenHash = hashResetToken(rawToken);
        user.resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);
        await user.save();

        const link = `${config.frontendUrl}/reset-password?token=${rawToken}`;
        await sendEmail(
          user.email,
          'إعادة تعيين كلمة المرور',
          `<p>وصلنا طلب لإعادة تعيين كلمة المرور.</p>` +
            `<p><a href="${link}">اضغط هنا لتعيين كلمة مرور جديدة</a></p>` +
            `<p>الرابط صالح ${RESET_TOKEN_TTL_MINUTES} دقيقة ولمرة واحدة. لو مش أنت اللي طلبت، تجاهل الرسالة.</p>`
        );
        await logAudit(req, {
          action: 'auth.password_reset_requested',
          resource: 'User',
          resourceId: user._id.toString(),
        });
      }
    }

    /* Same answer whether or not the address exists. */
    res.json({
      success: true,
      message: 'لو البريد ده مسجل عندنا، هيوصلك رابط لإعادة تعيين كلمة المرور.',
    });
  } catch (error) {
    next(error);
  }
};

export const resetPassword = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const rawToken = String(req.body?.token || '');
    const newPassword = req.body?.password;

    const policy = passwordPolicyError(newPassword);
    if (policy) {
      res.status(400).json({ message: policy });
      return;
    }
    if (!rawToken) {
      res.status(400).json({ message: 'رابط إعادة التعيين غير صالح' });
      return;
    }

    const user = await User.findOne({
      resetPasswordTokenHash: hashResetToken(rawToken),
      resetPasswordExpires: { $gt: new Date() },
    }).select('+password +tokenVersion +resetPasswordTokenHash +resetPasswordExpires');

    if (!user) {
      res.status(400).json({ message: 'رابط إعادة التعيين غير صالح أو منتهي الصلاحية' });
      return;
    }

    user.password = newPassword;
    user.tokenVersion = userTokenVersion(user) + 1;
    user.resetPasswordTokenHash = undefined;
    user.resetPasswordExpires = undefined;
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    await user.save();

    await logAudit(req, {
      action: 'auth.password_reset',
      resource: 'User',
      resourceId: user._id.toString(),
    });

    clearAuthCookie(res);
    res.json({ success: true, message: 'تم تعيين كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.' });
  } catch (error) {
    next(error);
  }
};

/* ── Logout ──────────────────────────────────────────────────────────────── */
/* Confirms an address from the link in the mail. The token is single use and
   short lived; the answer never says whether an account exists. */
export const verifyEmail = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const raw = String(req.body?.token || '');
    if (!raw) {
      res.status(400).json({ success: false, message: 'رابط التأكيد غير صالح' });
      return;
    }
    const hash = hashResetToken(raw);
    const user = await User.findOne({
      emailVerificationTokenHash: hash,
      emailVerificationExpires: { $gt: new Date() },
    }).select('+emailVerificationTokenHash +emailVerificationExpires');

    if (!user) {
      res.status(400).json({ success: false, message: 'رابط التأكيد غير صالح أو منتهي الصلاحية' });
      return;
    }

    /* Assigning `undefined` to a path is a no-op in Mongoose, so the token hash
       stayed in the document and the same confirmation link kept working a
       second time. Unset it explicitly to make the link single-use. */
    await User.updateOne(
      { _id: user._id },
      {
        $set: { emailVerified: true },
        $unset: { emailVerificationTokenHash: 1, emailVerificationExpires: 1 },
      }
    );

    await logAudit(req, { action: 'auth.email_verified', resource: 'User', resourceId: user._id.toString() });
    res.json({ success: true, message: 'تم تأكيد البريد الإلكتروني. يمكنك تسجيل الدخول الآن.' });
  } catch (error) {
    next(error);
  }
};

/* Re-sends the confirmation link. Always the same answer, whatever the state
   of the address, so it cannot be used to discover accounts. */
export const resendVerification = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const neutral = { success: true, message: 'لو الحساب موجود وغير مؤكد، وصلك رابط جديد.' };
    if (!email) {
      res.json(neutral);
      return;
    }
    const user = await User.findOne({ email }).select('+emailVerificationTokenHash');
    if (!user || user.emailVerified !== false) {
      res.json(neutral);
      return;
    }
    const rawVerification = crypto.randomBytes(32).toString('hex');
    user.emailVerificationTokenHash = hashResetToken(rawVerification);
    user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await user.save();
    await sendVerificationEmail(user.email, rawVerification);
    res.json(neutral);
  } catch (error) {
    next(error);
  }
};

export const logout = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (req.user?.id) {
      await User.updateOne({ _id: req.user.id }, { $inc: { tokenVersion: 1 } });
      await logAudit(req, { action: 'auth.logout', resource: 'User', resourceId: req.user.id });
    }
    clearAuthCookie(res);
    clearCsrfToken(res);
    res.json({ success: true, message: 'تم تسجيل الخروج' });
  } catch (error) {
    next(error);
  }
};
