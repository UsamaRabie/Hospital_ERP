import { Request, Response, NextFunction } from 'express';
import { Error as MongooseError } from 'mongoose';
import jwt from 'jsonwebtoken';
import { logger } from '../utils/logger';

interface ErrorShape extends Error {
  statusCode?: number;
  code?: number | string;
  keyValue?: Record<string, string>;
  errors?: Record<string, { message: string }>;
}

/**
 * Single centralized error handler for the whole API.
 * - Errors carrying statusCode (AppError, TransitionError, SlotUnavailableError) pass through
 * - Mongoose ValidationError / CastError / duplicate key → 400
 * - JWT errors → 401
 * - Anything else → 500, generic message, details logged server-side only
 */
export const errorHandler = (err: ErrorShape, _req: Request, res: Response, _next: NextFunction): void => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'خطأ في الخادم الداخلي';

  if (err.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    message = Object.values(err.errors).map((e) => e.message).join('، ');
  }

  if (err.code === 11000 && err.keyValue) {
    statusCode = 400;
    const field = Object.keys(err.keyValue)[0];
    message = `قيمة ${field} موجودة مسبقاً`;
  }

  if (err.name === 'CastError' || err instanceof MongooseError.CastError) {
    statusCode = 400;
    message = 'معرّف غير صالح';
  }

  if (err instanceof jwt.JsonWebTokenError || err instanceof jwt.TokenExpiredError) {
    statusCode = 401;
    message = 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول من جديد';
  }

  if (statusCode >= 500) {
    logger.error(`[500] ${message}`, { stack: err.stack });
    // Never leak internals on unexpected failures
    if (!err.statusCode) message = 'خطأ في الخادم الداخلي';
  }

  // Stable machine-readable codes (AppError carries string codes;
  // numeric codes belong to mongoose/driver internals and are never exposed)
  const stableCode = typeof err.code === 'string' ? err.code : undefined;

  res.status(statusCode).json({
    success: false,
    message,
    ...(stableCode ? { code: stableCode } : {}),
    ...(process.env.NODE_ENV === 'development' && statusCode >= 500 ? { stack: err.stack } : {}),
  });
};

export const notFound = (req: Request, res: Response): void => {
  res.status(404).json({ success: false, message: `المسار ${req.originalUrl} غير موجود` });
};
