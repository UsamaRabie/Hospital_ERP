import { Router } from 'express';
import { body } from 'express-validator';
import {
  register,
  login,
  googleAuth,
  getMe,
  updateProfile,
  forgotPassword,
  resetPassword,
  logout,
  verifyEmail,
  resendVerification,
} from '../controllers/authController';
import { protect } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { uploadSingleImage } from '../middleware/upload';
import { rateLimiters } from '../middleware/rateLimiter';
import { MAX_PASSWORD_LENGTH } from '../utils/passwordPolicy';

const router = Router();

/* Length is only bounded here; the strength policy (10+ chars, letter + digit,
   not a common password) lives in utils/passwordPolicy so register, reset and
   change all answer with the same message. */
const registerRules = [
  body('name').trim().notEmpty().withMessage('الاسم مطلوب').isLength({ max: 80 }).withMessage('الاسم طويل جداً'),
  body('email').trim().isEmail().withMessage('بريد إلكتروني غير صالح').normalizeEmail(),
  body('password')
    .isString()
    .isLength({ min: 1, max: MAX_PASSWORD_LENGTH })
    .withMessage('كلمة المرور مطلوبة'),
];

const loginRules = [
  body('email').trim().isEmail().withMessage('بريد إلكتروني غير صالح').normalizeEmail(),
  body('password').notEmpty().withMessage('كلمة المرور مطلوبة'),
];

const forgotRules = [
  body('email').trim().isEmail().withMessage('بريد إلكتروني غير صالح').normalizeEmail(),
];

const resetRules = [
  body('token').isString().isLength({ min: 32, max: 200 }).withMessage('رابط إعادة التعيين غير صالح'),
  body('password')
    .isString()
    .isLength({ min: 1, max: MAX_PASSWORD_LENGTH })
    .withMessage('كلمة المرور مطلوبة'),
];

router.post('/register', validate(registerRules), register);
router.post('/login', validate(loginRules), login);
router.post('/google', rateLimiters.googleAuth, googleAuth);

/* Self-service password recovery + session end. Both are rate limited per IP;
   the login path additionally locks an account after repeated failures. */
router.post('/forgot-password', rateLimiters.passwordReset, validate(forgotRules), forgotPassword);
router.post('/reset-password', rateLimiters.passwordReset, validate(resetRules), resetPassword);
router.post('/logout', protect, logout);

/* Address confirmation. Both are token/email driven so an unverified account
   can finish the flow before it has any other access. */
router.post(
  '/verify-email',
  rateLimiters.passwordReset,
  validate([body('token').isString().isLength({ min: 32, max: 200 }).withMessage('رابط التأكيد غير صالح')]),
  verifyEmail
);
router.post('/resend-verification', rateLimiters.passwordReset, validate(forgotRules), resendVerification);

router.get('/me', protect, getMe);
router.put('/profile', protect, uploadSingleImage, updateProfile);

export default router;
