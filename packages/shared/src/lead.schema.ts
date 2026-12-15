import { z } from 'zod';
import { e164PhoneSchema } from './auth.schema';

export const MAX_LEAD_TAGS = 20;

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Invalid email address'));

const leadNameSchema = z.string().trim().min(1, 'Name is required').max(120);
const sourceSchema = z.string().trim().min(1, 'Source cannot be empty').max(100);
const tagSchema = z.string().trim().min(1, 'Tag cannot be empty').max(50);

// Explicit .max() on every array (Zod DoS rule). Duplicates are dropped.
const tagsSchema = z
  .array(tagSchema)
  .max(MAX_LEAD_TAGS, `At most ${MAX_LEAD_TAGS} tags`)
  .transform((tags) => [...new Set(tags)]);

export const createLeadSchema = z.strictObject({
  name: leadNameSchema,
  phone: e164PhoneSchema,
  altPhone: e164PhoneSchema.optional(),
  email: emailSchema.optional(),
  source: sourceSchema.optional(),
  tags: tagsSchema.optional(),
  // Defaults to the first status (lowest position) of the company.
  statusId: objectIdString.optional(),
  // Defaults to the caller. Rep: own only. Manager: own team. Admin: any active user.
  ownerId: objectIdString.optional(),
});

// ownerId is deliberately not accepted here: owners change only through POST /leads/:id/assign.
export const updateLeadSchema = z
  .strictObject({
    name: leadNameSchema.optional(),
    phone: e164PhoneSchema.optional(),
    // null clears the field
    altPhone: e164PhoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    source: sourceSchema.nullable().optional(),
    tags: tagsSchema.optional(),
    statusId: objectIdString.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field is required',
  });

export const assignLeadSchema = z.strictObject({
  ownerId: objectIdString,
});

// Note: in a URL, send the phone filter as %2B91... (a raw "+" decodes to a space).
export const listLeadsQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: objectIdString.optional(),
  statusId: objectIdString.optional(),
  ownerId: objectIdString.optional(),
  source: sourceSchema.optional(),
  tag: tagSchema.optional(),
  phone: e164PhoneSchema.optional(),
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type AssignLeadInput = z.infer<typeof assignLeadSchema>;
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export interface LeadResponse {
  id: string;
  companyId: string;
  ownerId: string;
  statusId: string;
  name: string;
  phone: string;
  altPhone?: string;
  email?: string;
  source?: string;
  tags: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadListResponse {
  items: LeadResponse[];
  nextCursor: string | null;
}
