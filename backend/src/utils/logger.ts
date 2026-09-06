/* Structured console logger.
   Deliberately dependency-free: one place to swap for pino/winston later.
   Secrets/medical payloads must never be passed to these functions. */

type Level = 'info' | 'warn' | 'error';

function emit(level: Level, msg: string, meta?: unknown): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...(meta && process.env.NODE_ENV === 'development' ? { meta } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (msg: string, meta?: unknown) => emit('info', msg, meta),
  warn: (msg: string, meta?: unknown) => emit('warn', msg, meta),
  error: (msg: string, meta?: unknown) => emit('error', msg, meta),
};

/**
 * Fire-and-forget execution for non-critical work (external notifications,
 * cache invalidation, ...). Failures are logged but never propagate to the
 * request handler — a failed Telegram push must never fail a prescription.
 */
export function fireAndForget(promise: Promise<unknown>, label: string): void {
  promise.catch((e) => logger.error(`[fire-and-forget] ${label} failed`, { message: String(e) }));
}
