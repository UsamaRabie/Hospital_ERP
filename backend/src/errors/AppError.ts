import { logger } from '../utils/logger';

/**
 * Application error with an HTTP status code. Services throw these;
 * the centralized errorHandler maps them to HTTP responses.
 */
export class AppError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
    Error.captureStackTrace?.(this, this.constructor);
    logger.info(`AppError(${statusCode}): ${message}`);
  }
}

export const badRequest = (message: string) => new AppError(message, 400);
export const unauthorized = (message = 'غير مصرح') => new AppError(message, 401);
export const forbidden = (message: string) => new AppError(message, 403);
export const notFoundError = (message: string) => new AppError(message, 404);
export const conflict = (message: string) => new AppError(message, 409);
