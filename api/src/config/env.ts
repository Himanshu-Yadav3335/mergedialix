import dotenv from 'dotenv';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined;

function requireSecret(envKey: string, devFallback: string): string {
  const value = process.env[envKey];
  if (value && value.trim().length >= 16) {
    return value.trim();
  }
  if (isProduction) {
    throw new Error(`Missing or insecure required environment variable: ${envKey}`);
  }
  return devFallback;
}

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  IS_PRODUCTION: isProduction,
  IS_TEST: isTest,
  PORT: Number(process.env.PORT ?? 4000),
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
