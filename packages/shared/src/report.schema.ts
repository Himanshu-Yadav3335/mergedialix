import { z } from 'zod';

export const teamActivityQuerySchema = z.strictObject({
  date: z.iso.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

export type TeamActivityQuery = z.infer<typeof teamActivityQuerySchema>;
