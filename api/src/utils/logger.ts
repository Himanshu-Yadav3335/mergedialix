import { env } from '../config/env';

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

export function logInfo(event: string, meta?: Record<string, string | number | boolean | undefined>): void {
  if (env.IS_TEST) {
    return;
  }
  const payload = {
    level: 'info',
    event,
    timestamp: new Date().toISOString(),
    ...(meta ?? {}),
  };
  console.info(JSON.stringify(payload));
}

export function logError(event: string, meta?: Record<string, string | number | boolean | undefined>): void {
  if (env.IS_TEST) {
    return;
  }
  const payload = {
    level: 'error',
    event,
    timestamp: new Date().toISOString(),
    ...(meta ?? {}),
  };
  console.error(JSON.stringify(payload));
}
