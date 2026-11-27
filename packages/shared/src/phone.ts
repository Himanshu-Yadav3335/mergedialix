import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

const E164_REGEX = /^\+[1-9]\d{6,14}$/;

/**
 * Normalizes a phone number to E.164 format (e.g. "+919876543210").
 * Returns null if the input cannot be parsed as a valid phone number.
 */
export function normalizePhoneE164(
  rawPhone: string,
  defaultCountry: CountryCode = 'IN',
): string | null {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return null;
  }

  const parsed = trimmed.startsWith('+')
    ? parsePhoneNumberFromString(trimmed)
    : parsePhoneNumberFromString(trimmed, defaultCountry);

  if (!parsed || !parsed.isValid()) {
    return null;
  }

  const e164 = parsed.number;
  return E164_REGEX.test(e164) ? e164 : null;
}

export function isValidE164Phone(phone: string): boolean {
  return E164_REGEX.test(phone);
}
