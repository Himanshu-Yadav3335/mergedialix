import { z } from 'zod';
import { e164PhoneSchema } from './auth.schema';
import { CALL_DIRECTIONS, MAX_EXCLUDED_NUMBERS, type CallDirection } from './constants';

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const MAX_SYNC_BATCH = 100;
export const CALL_DISPOSITIONS = [
  'connected',
  'not_reachable',
  'busy',
  'interested',
  'not_interested',
  'callback',
] as const;
export type CallDisposition = (typeof CALL_DISPOSITIONS)[number];

/** One device log entry. Validated per item, so a bad entry does not fail the batch. */
export const syncCallItemSchema = z.strictObject({
  deviceCallId: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(1).max(30),
  direction: z.enum(CALL_DIRECTIONS),
  startedAt: z.iso.datetime({ offset: true }),
  durationSeconds: z.number().int().min(0).max(86400),
  simSlot: z.number().int().min(0).max(2).optional(),
});

export const syncCallsSchema = z.strictObject({
  calls: z.array(z.unknown()).min(1).max(MAX_SYNC_BATCH),
});

export const listCallsQuerySchema = z.strictObject({
  repId: objectIdString.optional(),
  leadId: objectIdString.optional(),
  direction: z.enum(CALL_DIRECTIONS).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(128).optional(),
});

export const updateCallSchema = z
  .strictObject({
    disposition: z.enum(CALL_DISPOSITIONS).nullable().optional(),
    note: z.string().trim().min(1).max(2000).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required' });

export const setExcludedNumbersSchema = z.strictObject({
  numbers: z.array(e164PhoneSchema).max(MAX_EXCLUDED_NUMBERS),
});

export type SyncCallsInput = z.infer<typeof syncCallsSchema>;
export type ListCallsQuery = z.infer<typeof listCallsQuerySchema>;
export type UpdateCallInput = z.infer<typeof updateCallSchema>;
export type SetExcludedNumbersInput = z.infer<typeof setExcludedNumbersSchema>;

export type SyncCallStatus = 'created' | 'duplicate' | 'excluded' | 'invalid';

export interface SyncCallResult {
  index: number;
  deviceCallId: string | null;
  status: SyncCallStatus;
}

export interface CallResponse {
  id: string;
  companyId: string;
  repId: string;
  leadId?: string;
  phone: string;
  direction: CallDirection;
  startedAt: string;
  durationSeconds: number;
  simSlot?: number;
  disposition?: string;
  note?: string;
  deviceCallId: string;
}
