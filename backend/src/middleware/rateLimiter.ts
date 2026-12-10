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
  /* Public browsing: doctor availability + the doctor directory. Kept
     generous because a booking page reads several slots in a row. */
  publicRead: rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'عدد كبير من الطلبات، يرجى المحاولة لاحقاً' },
  }),
  googleAuth: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'محاولات دخول كثيرة جداً، يرجى المحاولة بعد 15 دقيقة' },
  }),
  messages: rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'أرسلت رسائل كثيرة في وقت قصير، انتظر قليلاً' },
  }),
  /* Password recovery: a handful of requests per hour per IP is plenty. */
  passwordReset: rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'طلبات كثيرة لإعادة تعيين كلمة المرور، حاول بعد ساعة' },
  }),
  telegramTest: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'محاولات كثيرة لإرسال رسالة اختبار، انتظر 15 دقيقة' },
  }),
  booking: rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'عدد كبير من محاولات الحجز، انتظر قليلاً' },
  }),
};
