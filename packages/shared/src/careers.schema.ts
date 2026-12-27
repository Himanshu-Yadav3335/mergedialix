import { z } from 'zod';

export const JOB_TYPES = ['Full-time', 'Part-time', 'Internship', 'Contract'] as const;
export const APPLICATION_STAGES = ['New', 'Reviewing', 'Interview', 'Offer', 'Hired', 'Declined'] as const;
export const RESUME_LIMIT = 2 * 1024 * 1024;
const line = z.string().trim().min(1).max(100).regex(/^[^\u0000-\u001f]+$/);
export const openingSchema = z.strictObject({
  title: line, location: line, kind: z.enum(JOB_TYPES),
  description: z.string().trim().min(1).max(4000),
});
export const candidateSchema = z.strictObject({
  name: line,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  note: z.string().trim().max(1500).default(''),
  consent: z.literal(true),
});
export const applicationSchema = candidateSchema.extend({
  resume: z.string().max(Math.ceil(RESUME_LIMIT / 3) * 4).pipe(z.base64()),
});
export type OpeningInput = z.infer<typeof openingSchema>;
export type Opening = OpeningInput & { id: string; open: boolean };
export type ApplicationInput = z.infer<typeof applicationSchema>;
export type Candidate = Pick<ApplicationInput, 'name' | 'email' | 'note'> & {
  id: string; jobId: string; title: string; stage: typeof APPLICATION_STAGES[number]; createdAt: string;
};
export interface CareersPage<T> { items: T[]; next: string | null }
