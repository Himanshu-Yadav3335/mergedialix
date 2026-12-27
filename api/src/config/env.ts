import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV;
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test' || process.env.JEST_WORKER_ID !== undefined;
const allowDevFallback = nodeEnv === 'development' || isTest;

function requireSecret(envKey: string, devFallback: string): string {
  const value = process.env[envKey];
  if (value && value.trim().length >= 16) {
    return value.trim();
  }
  if (!allowDevFallback) {
    throw new Error(`Missing or insecure required environment variable: ${envKey}`);
  }
  return devFallback;
}

function parseNonNegativeInt(envKey: string, defaultValue: number): number {
  const raw = process.env[envKey];
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid non-negative integer for environment variable: ${envKey}`);
  }
  return Number(trimmed);
}

function parsePort(envKey: string, defaultValue: number): number {
  const raw = process.env[envKey];
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }
  const trimmed = raw.trim();
  // Digits only: rejects '-1', '80.5', '1e3', '3000abc' and similar.
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid port for environment variable: ${envKey} (must be an integer from 1 to 65535)`);
  }
  const port = Number(trimmed);
  if (port < 1 || port > 65535) {
    throw new Error(`Invalid port for environment variable: ${envKey} (must be an integer from 1 to 65535)`);
  }
  return port;
}

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

function parseLogLevel(envKey: string, defaultValue: LogLevel): LogLevel {
  const raw = process.env[envKey];
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }
  const normalized = raw.trim().toLowerCase();
  const match = LOG_LEVELS.find((level) => level === normalized);
  if (!match) {
    throw new Error(
      `Invalid log level for environment variable: ${envKey} (allowed: ${LOG_LEVELS.join(', ')})`,
    );
  }
  return match;
}

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  IS_PRODUCTION: isProduction,
  IS_TEST: isTest,
  contactTo: process.env.CONTACT_TO?.trim() ?? '',
  careers: {
    company: process.env.CAREERS_COMPANY_ID?.trim().toLowerCase() ?? '',
    bucket: process.env.CAREERS_BUCKET?.trim() ?? '',
    region: process.env.CAREERS_REGION?.trim() ?? '',
    endpoint: process.env.CAREERS_ENDPOINT?.trim() || undefined,
    accessKeyId: process.env.CAREERS_ACCESS_KEY_ID?.trim() ?? '',
    secretAccessKey: process.env.CAREERS_SECRET_ACCESS_KEY?.trim() ?? '',
  },
  invitationEmail: {
    apiKey: process.env.RESEND_API_KEY?.trim() ?? '',
    from: process.env.INVITATION_FROM?.trim() ?? '',
    origin: process.env.INVITATION_WEB_ORIGIN?.trim() ?? '',
  },
  PORT: parsePort('PORT', 4000),
  TRUST_PROXY_HOPS: parseNonNegativeInt('TRUST_PROXY_HOPS', 0),
  LOG_LEVEL: parseLogLevel('LOG_LEVEL', isTest ? 'silent' : 'info'),
  MONGODB_URI: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/mergedialix?replicaSet=rs0',
  JWT_ACCESS_SECRET: requireSecret(
    'JWT_ACCESS_SECRET',
    'dev-only-access-secret-change-in-production-32chars',
  ),
  OTP_SECRET: requireSecret(
    'OTP_SECRET',
    'dev-only-otp-hmac-secret-change-in-production-32chars',
  ),
  CORS_ORIGIN: (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  ACCESS_TOKEN_EXPIRES_IN_SECONDS: 15 * 60, // 15 minutes
  REFRESH_TOKEN_EXPIRES_IN_DAYS: 30, // 30 days
  OTP_EXPIRES_IN_SECONDS: 5 * 60, // 5 minutes
  OTP_MAX_ATTEMPTS: 5,
  BCRYPT_ROUNDS: isTest ? 4 : 12,
} as const;
