import { z } from 'zod';
import { e164PhoneSchema } from './auth.schema';

export const CONTACT_TOPICS = ['Sales & demos', 'Product support', 'Partnerships', 'General enquiry'] as const;
const singleLine = z.string().trim().min(1, 'Please complete this field.').max(100)
  .regex(/^[^\r\n\u0000-\u001f]+$/, 'Use a single line.');

export const contactSchema = z.strictObject({
  name: singleLine,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.')),
  phone: z.string().trim().regex(/^\+?[\d ().-]+$/, 'Enter a valid phone number.').pipe(e164PhoneSchema).optional(),
  company: singleLine.optional(),
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(1, 'Please enter a message.').max(3000),
  website: z.string().max(500).optional(),
});

export type ContactInput = z.infer<typeof contactSchema>;
export interface ContactResponse {
  accepted: true;
  acknowledgementQueued: boolean;
}
