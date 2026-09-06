import rateLimit from 'express-rate-limit';

const windowMs = 15 * 60 * 1000;

export const rateLimiters = {
  global: rateLimit({
    windowMs,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'عدد كبير من الطلبات، يرجى المحاولة لاحقاً' },
  }),
  login: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'محاولات دخول كثيرة جداً، يرجى المحاولة بعد 15 دقيقة' },
  }),
  register: rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'تم تجاوز الحد المسموح للتسجيل، حاول لاحقاً' },
  }),
  booking: rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'عدد كبير من محاولات الحجز، انتظر قليلاً' },
  }),
};
