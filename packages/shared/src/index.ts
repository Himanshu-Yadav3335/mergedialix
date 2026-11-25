import { z } from 'zod';

export const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

export const e164PhoneSchema = z
  .string()
  .trim()
  .regex(E164_PHONE_REGEX, 'Phone number must be in valid E.164 format (e.g. +919876543210)');

export const USER_ROLES = ['admin', 'manager', 'rep'] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

export const CALL_DIRECTIONS = ['incoming', 'outgoing', 'missed'] as const;
export const callDirectionSchema = z.enum(CALL_DIRECTIONS);
export type CallDirection = z.infer<typeof callDirectionSchema>;

export const TASK_STATUSES = ['pending', 'completed', 'cancelled'] as const;
export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const COMPANY_PLANS = ['trial', 'starter', 'growth'] as const;
export const companyPlanSchema = z.enum(COMPANY_PLANS);
export type CompanyPlan = z.infer<typeof companyPlanSchema>;

export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;