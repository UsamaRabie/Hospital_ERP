import { Router } from 'express';
import { body } from 'express-validator';
import { register, login, googleAuth, getMe, updateProfile } from '../controllers/authController';
import { protect } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { uploadSingleImage } from '../middleware/upload';
import { rateLimiters } from '../middleware/rateLimiter';

const router = Router();

const registerRules = [
  body('name').trim().notEmpty().withMessage('الاسم مطلوب').isLength({ max: 80 }).withMessage('الاسم طويل جداً'),
  body('email').trim().isEmail().withMessage('بريد إلكتروني غير صالح').normalizeEmail(),
  body('password')
    .isLength({ min: 6 }).withMessage('كلمة المرور يجب أن لا تقل عن 6 أحرف')
    .isLength({ max: 128 }).withMessage('كلمة المرور طويلة جداً'),
];

const loginRules = [
  body('email').trim().isEmail().withMessage('بريد إلكتروني غير صالح').normalizeEmail(),
  body('password').notEmpty().withMessage('كلمة المرور مطلوبة'),
];

router.post('/register', validate(registerRules), register);
router.post('/login', validate(loginRules), login);
router.post('/google', rateLimiters.googleAuth, googleAuth);
router.get('/me', protect, getMe);
router.put('/profile', protect, uploadSingleImage, updateProfile);

export default router;
