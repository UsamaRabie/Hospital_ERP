import { authApi } from './api';

/* The session is an httpOnly cookie, so the profile in localStorage is only a
   cache of it. When the cache is gone (a cleared browser, another tab, a
   private window) the cookie may still be valid: ask the API who the caller is
   before deciding the visitor is signed out. Without this the guards sent a
   signed-in visitor to /login, the server saw the cookie and sent them back to
   the dashboard, and the two bounced forever on a blank screen. */
let inflight: Promise<Record<string, unknown> | null> | null = null;

export function ensureSession(): Promise<Record<string, unknown> | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const cached = localStorage.getItem('user');
  if (cached) {
    try {
      return Promise.resolve(JSON.parse(cached));
    } catch {
      /* corrupt cache: fall through to the API */
    }
  }
  if (!inflight) {
    inflight = authApi
      .getMe()
      .then((res) => {
        const user = res.data?.user ?? res.data?.data?.user ?? null;
        if (user) localStorage.setItem('user', JSON.stringify(user));
        return user;
      })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight as Promise<Record<string, unknown> | null>;
}
