import { z } from 'zod';
import { e164PhoneSchema, userRoleSchema, type UserRole } from './auth.schema';

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Invalid email address'));

export const registrationSchema = z.strictObject({
  companyName: z.string().trim().min(1, 'Enter a company name.').max(120),
  name: z.string().trim().min(1, 'Enter your name.').max(120),
  email: emailSchema,
  phone: e164PhoneSchema,
});
export type RegistrationInput = z.infer<typeof registrationSchema>;

export const workspaceProfileSchema = registrationSchema.pick({ companyName: true });
export interface WorkspaceSetup {
  companyName: string;
  hasTeammate: boolean;
  hasLead: boolean;
  hasSyncedCall: boolean;
  hasFollowUp: boolean;
}

export const issueInvitationSchema = z.strictObject({
  email: emailSchema,
  sendEmail: z.boolean().optional(),
});

export const acceptInvitationSchema = z.strictObject({
  token: z.string().min(1).max(1024),
  email: emailSchema,
  password: z.string().min(12, 'Use at least 12 characters.').max(128)
    .refine(value => new TextEncoder().encode(value).length <= 72, 'Password exceeds 72 bytes.'),
});

export const registrationLinkSchema = acceptInvitationSchema.pick({ token: true });
export const completeRegistrationSchema = acceptInvitationSchema.pick({ token: true, password: true });
export type CompleteRegistrationInput = z.infer<typeof completeRegistrationSchema>;

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });
export const resetPasswordSchema = acceptInvitationSchema.pick({ token: true, password: true });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
export interface InvitationResponse {
  emailStatus?: 'queued' | 'unconfirmed';
  token: string;
  expiresAt: string;
}

export const createUserSchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required').max(120),
  phone: e164PhoneSchema,
  email: emailSchema.optional(),
  role: userRoleSchema,
  managerId: objectIdString.optional(),
});

export const updateUserSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    phone: e164PhoneSchema.optional(),
    email: emailSchema.optional(),
    role: userRoleSchema.optional(),
    // null clears the manager
    managerId: objectIdString.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field is required',
  });

export const listUsersQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: objectIdString.optional(),
  role: userRoleSchema.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export interface UserResponse {
  invitationStatus?: 'ready' | 'pending' | 'expired' | 'accepted';
  invitationExpiresAt?: string;
  id: string;
  companyId: string;
  name: string;
  phone: string;
  email?: string;
  role: UserRole;
  managerId?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserListResponse {
  items: UserResponse[];
  nextCursor: string | null;
}
