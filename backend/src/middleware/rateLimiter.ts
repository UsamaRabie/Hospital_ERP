import rateLimit from 'express-rate-limit';
import MongoRateLimitStore from './mongoRateLimitStore';

const windowMs = 15 * 60 * 1000;

/* A hospital sits behind one network address, so per-IP budgets are shared by
   every member of staff on shift. They are sized for that: a handover where a
   few hundred people sign in at once must never be throttled. Brute-force
   protection lives per account instead (failedLoginAttempts/lockUntil in the
   login controller), which is what a shared address cannot dilute. */

/* Every limiter keeps its counters in the shared store, so two API instances
   enforce one budget instead of one each. The store falls back to memory only
   when Mongo is unreachable or RATE_LIMIT_STORE=memory (single dev process). */
export const rateLimiters = {
  global: rateLimit({
    windowMs,
    max: 5000,
    store: new MongoRateLimitStore(windowMs, 'global'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'عدد كبير من الطلبات، يرجى المحاولة لاحقاً' },
  }),
  login: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    store: new MongoRateLimitStore(15 * 60 * 1000, 'login'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'محاولات دخول كثيرة جداً، يرجى المحاولة بعد 15 دقيقة' },
  }),
  register: rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    store: new MongoRateLimitStore(60 * 60 * 1000, 'register'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'تم تجاوز الحد المسموح للتسجيل، حاول لاحقاً' },
  }),
  /* Public browsing: doctor availability + the doctor directory. Kept
     generous because a booking page reads several slots in a row. */
  publicRead: rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 600,
    store: new MongoRateLimitStore(10 * 60 * 1000, 'publicRead'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'عدد كبير من الطلبات، يرجى المحاولة لاحقاً' },
  }),
  googleAuth: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    store: new MongoRateLimitStore(15 * 60 * 1000, 'googleAuth'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'محاولات دخول كثيرة جداً، يرجى المحاولة بعد 15 دقيقة' },
  }),
  messages: rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 200,
    store: new MongoRateLimitStore(10 * 60 * 1000, 'messages'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'أرسلت رسائل كثيرة في وقت قصير، انتظر قليلاً' },
  }),
  /* Password recovery: a handful of requests per hour per IP is plenty. */
  passwordReset: rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    store: new MongoRateLimitStore(60 * 60 * 1000, 'passwordReset'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'طلبات كثيرة لإعادة تعيين كلمة المرور، حاول بعد ساعة' },
  }),
  telegramTest: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    store: new MongoRateLimitStore(15 * 60 * 1000, 'telegramTest'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'محاولات كثيرة لإرسال رسالة اختبار، انتظر 15 دقيقة' },
  }),
  booking: rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 200,
    store: new MongoRateLimitStore(10 * 60 * 1000, 'booking'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'عدد كبير من محاولات الحجز، انتظر قليلاً' },
  }),
};
