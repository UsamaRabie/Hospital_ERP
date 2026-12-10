import type { Request, Response } from 'express';
import { config } from '../config/env';

/* The session token is carried in an httpOnly cookie so page JavaScript (and
   therefore any XSS) cannot read it. SameSite=Lax keeps it off cross-site
   POSTs, which is what blocks CSRF for this API. */
export const AUTH_COOKIE = 'token';
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.env === 'production',
  path: '/',
  ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
});

const readCookie = (header: string | undefined, name: string): string | undefined => {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
};

export const readAuthCookie = (req: Request): string | undefined =>
  readCookie(req.headers?.cookie, AUTH_COOKIE);

export const setAuthCookie = (res: Response, token: string): void => {
  res.cookie(AUTH_COOKIE, token, { ...cookieOptions(), maxAge: MAX_AGE_MS });
};

export const clearAuthCookie = (res: Response): void => {
  res.clearCookie(AUTH_COOKIE, cookieOptions());
};
