import { z } from 'zod';
import { e164PhoneSchema, userRoleSchema, type UserRole } from './auth.schema';

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Invalid email address'));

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