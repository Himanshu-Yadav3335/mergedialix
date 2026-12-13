import pino, { type DestinationStream, type Logger, type LoggerOptions } from 'pino';
import { env, type LogLevel } from '../config/env';
import { getRequestId } from './request-context';

/**
 * Masks a phone number so full phone numbers are never written to logs.
 */
export function maskPhone(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.length <= 4) {
    return '****';
  }
  return `***${trimmed.slice(-4)}`;
}

type LogMeta = Record<string, string | number | boolean | undefined>;

// Defense in depth: callers must never pass these, but if one does, the value is censored.
const SENSITIVE_KEYS = [
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'otp',
  'authorization',
  'cookie',
  'phone',
  'email',
];
const REDACT_PATHS = SENSITIVE_KEYS.flatMap((key) => [key, `*.${key}`]);

export interface CreateLoggerOptions {
  level?: LogLevel;
  destination?: DestinationStream;
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const config: LoggerOptions = {
    level: options.level ?? env.LOG_LEVEL,
    base: { service: 'mergedialix-api' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label: string) => ({ level: label }),
    },
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    // Puts the current request ID on every line logged while a request is being handled.
    mixin: () => {
      const requestId = getRequestId();
      return requestId ? { requestId } : {};
    },
  };
  return options.destination ? pino(config, options.destination) : pino(config);
}

export const logger = createLogger();

export function logInfo(event: string, meta?: LogMeta): void {
  logger.info({ ...meta, event });
}

export function logError(event: string, meta?: LogMeta): void {
  logger.error({ ...meta, event });
}