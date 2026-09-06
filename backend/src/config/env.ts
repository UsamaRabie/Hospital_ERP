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
  const nodeEnv = (process.env.NODE_ENV || 'development') as AppConfig['env'];
  const isProd = nodeEnv === 'production';

  const config: AppConfig = {
    env: nodeEnv,
    port: Number(process.env.PORT) || 5000,
    mongoUri: requireEnv('MONGODB_URI'),
    jwtSecret: requireEnv('JWT_SECRET'),
    jwtExpire: process.env.JWT_EXPIRE || '30d',
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  };

  if (isProd && config.jwtSecret.length < 32) {
    logger.error('JWT_SECRET must be at least 32 characters in production');
    process.exit(1);
  }

  return config;
}

export const config = buildConfig();
