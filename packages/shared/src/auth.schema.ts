import { z } from 'zod';
import { normalizePhoneE164 } from './phone';

export const USER_ROLES = ['admin', 'manager', 'rep'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const userRoleSchema = z.enum(USER_ROLES);

export const e164PhoneSchema = z
  .string()
  .trim()
  .min(1, 'Phone number is required')
  .max(25, 'Phone number is too long')
  .transform((value, ctx) => {
    const normalized = normalizePhoneE164(value);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid phone number; must be valid or E.164 format',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const otpRequestSchema = z
  .object({
    phone: e164PhoneSchema,
  })
  .strict();

export const otpVerifySchema = z
  .object({
    phone: e164PhoneSchema,
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code'),
    deviceId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().email('Invalid email address').toLowerCase(),
    password: z.string().min(1, 'Password is required').max(128),
    deviceId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string().trim().min(20, 'Invalid refresh token').max(512),
    deviceId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const logoutSchema = z
  .object({
    refreshToken: z.string().trim().min(20, 'Invalid refresh token').max(512),
  })
  .strict();

export type OtpRequestInput = z.infer<typeof otpRequestSchema>;
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;

export interface ApiErrorResponse {
  code: string;
  message: string;
  details: unknown;
}

export interface AuthUserSummary {
  id: string;
  companyId: string;
  name: string;
  phone: string;
  email?: string;
  role: UserRole;
}

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: AuthUserSummary;
}
