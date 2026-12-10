import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { config } from '../config/env';
import { readAuthCookie } from '../utils/cookies';

/* CSRF defence that does not lean on SameSite alone: a random token is put in a
   cookie that page JavaScript may read, and every state-changing request made
   with cookie credentials must echo it in the X-CSRF-Token header. A cross-site
   form post can carry the session cookie but cannot read the token, so it fails
   here. Bearer-token callers are exempt: a header credential is not ambient. */
export const CSRF_COOKIE = 'csrf';
export const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const cookieOptions = () => ({
  httpOnly: false,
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
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
};

export const issueCsrfToken = (res: Response): string => {
  const token = crypto.randomBytes(24).toString('hex');
  res.cookie(CSRF_COOKIE, token, { ...cookieOptions(), maxAge: 12 * 60 * 60 * 1000 });
  return token;
};

export const clearCsrfToken = (res: Response): void => {
  res.clearCookie(CSRF_COOKIE, cookieOptions());
};

export const csrfProtect = (req: Request, res: Response, next: NextFunction): void => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  /* Header credentials are not sent automatically by browsers, so a request
     carrying a bearer token cannot be forged cross-site. */
  if (req.headers.authorization) {
    next();
    return;
  }
  if (!readAuthCookie(req)) {
    next();
    return;
  }
  const cookieToken = readCookie(req.headers.cookie, CSRF_COOKIE);
  if (!cookieToken) {
    /* Fail closed. A cookie-authenticated write without the double-submit token
       cannot be told apart from a forged cross-site write, so it is refused
       even when the session predates the token (an old session, or a first
       write after a deploy). The token is issued with this refusal, so the
       caller's next attempt carries it; the client shows its "refresh the page"
       message once. Letting the write through here would have made the very
       first write of any session forgeable. */
    issueCsrfToken(res);
    res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_MISSING',
      message: 'انتهت صلاحية الجلسة، حدّث الصفحة وحاول مرة أخرى',
    });
    return;
  }
  const headerToken = req.headers[CSRF_HEADER];
  if (!headerToken || String(headerToken) !== cookieToken) {
    res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_INVALID',
      message: 'انتهت صلاحية الجلسة، حدّث الصفحة وحاول مرة أخرى',
    });
    return;
  }
  next();
};
