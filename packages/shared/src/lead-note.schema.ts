import { z } from 'zod';

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const MAX_LEAD_NOTE_BODY_LENGTH = 2000;

export const createLeadNoteSchema = z.strictObject({
  body: z
    .string()
    .trim()
    .min(1, 'Note body is required')
    .max(MAX_LEAD_NOTE_BODY_LENGTH, `Note body must be at most ${MAX_LEAD_NOTE_BODY_LENGTH} characters`),
});

export const listLeadNotesQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: objectIdString.optional(),
});

export type CreateLeadNoteInput = z.infer<typeof createLeadNoteSchema>;
export type ListLeadNotesQuery = z.infer<typeof listLeadNotesQuerySchema>;

export interface LeadNoteResponse {
  id: string;
  companyId: string;
  leadId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface LeadNoteListResponse {
  items: LeadNoteResponse[];
  nextCursor: string | null;
}
