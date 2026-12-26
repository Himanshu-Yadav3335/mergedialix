import { z } from 'zod';

export const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

export const CALL_DIRECTIONS = ['incoming', 'outgoing', 'missed'] as const;
export const callDirectionSchema = z.enum(CALL_DIRECTIONS);
export type CallDirection = z.infer<typeof callDirectionSchema>;

export const TASK_STATUSES = ['pending', 'completed', 'cancelled'] as const;
export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export const MAX_EXCLUDED_NUMBERS = 500;
export const AUDIT_ACTIONS = [
  'company.register',
  'user.create',
  'user.invite',
  'user.password-reset',
  'user.accept-invitation',
  'user.update',
  'user.deactivate',
  'lead.create',
  'lead.update',
  'lead.delete',
  'lead.assign',
  'pipeline.update',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];