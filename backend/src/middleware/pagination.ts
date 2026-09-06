import { Request, Response, NextFunction } from 'express';
import { DEFAULT_LIMIT, MAX_LIMIT } from '../utils/pagination';

/**
 * Global request sanitizer for list endpoints.
 * Clamps page/limit BEFORE any handler runs so controllers can keep using
 * plain Number(req.query.limit) without trusting client input.
 * Mounted once on /api in server.ts.
 */
export const normalizePagination = (req: Request, _res: Response, next: NextFunction): void => {
  const pageRaw = Number(req.query.page);
  const limitRaw = Number(req.query.limit);

  if (!Number.isFinite(pageRaw) || pageRaw < 1) {
    req.query.page = '1';
  }

  if (!Number.isFinite(limitRaw) || limitRaw < 1) {
    // Leave undefined so each controller's own default applies
    delete req.query.limit;
  } else {
    req.query.limit = String(Math.min(Math.floor(limitRaw), MAX_LIMIT));
  }

  next();
};
