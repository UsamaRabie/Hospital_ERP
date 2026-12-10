/* Centralized, validated configuration.
   The app fails fast at startup if critical variables are missing. */

import { logger } from '../utils/logger';

interface AppConfig {
  env: 'development' | 'production' | 'test';
  port: number;
  mongoUri: string;
  jwtSecret: string;
  jwtExpire: string;
  frontendUrl: string;
  /* Number of reverse proxies in front of the app that may set
     X-Forwarded-For. 0 (the default) means "trust nobody": the client IP comes
     from the socket, so rate limiting and the audit trail can never be steered
     by a header the caller controls. */
  trustProxy: number;
  /* Highest discount (percent of the invoice subtotal) a caller without the
     invoices.discount_override permission may apply. */
  discountCapPercent: number;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    logger.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
  return value;
}

function buildConfig(): AppConfig {
  /* Fail closed: an unset NODE_ENV must never silently enable development
     behaviour (stack traces in 500 responses, verbose request logging, and the
     JWT-secret length check being skipped). */
  const nodeEnv = (process.env.NODE_ENV || 'production') as AppConfig['env'];
  const isProd = nodeEnv === 'production';

  const config: AppConfig = {
    env: nodeEnv,
    port: Number(process.env.PORT) || 5000,
    mongoUri: requireEnv('MONGODB_URI'),
    jwtSecret: requireEnv('JWT_SECRET'),
    jwtExpire: process.env.JWT_EXPIRE || '12h',
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
    discountCapPercent: parsePercent(process.env.DISCOUNT_CAP_PERCENT, 10),
  };

  if (isProd && config.jwtSecret.length < 32) {
    logger.error('JWT_SECRET must be at least 32 characters in production');
    process.exit(1);
  }

  return config;
}

function parseTrustProxy(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function parsePercent(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(n, 100);
}

export const config = buildConfig();
