import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { e164PhoneSchema } from '@mergedialix/shared';
import { env } from '../config/env';
import { runWithTenant } from '../db/tenant-context';
import { ConflictError, ValidationError } from '../errors/app-error';
import { CompanyModel } from '../models/company.model';
import { LeadStatusModel } from '../models/lead-status.model';
import { UserModel } from '../models/user.model';

/** Default lead statuses created for the first company, in pipeline order. */
export const DEFAULT_LEAD_STATUSES = [
  'New',
  'Contacted',
  'Interested',
  'Follow-up',
  'Won',
  'Lost',
] as const;

/** Environment variables the seed CLI reads. Only names are ever shown in errors. */
export const SEED_ENV_VARS = {
  companyName: 'SEED_COMPANY_NAME',
  adminName: 'SEED_ADMIN_NAME',
  adminPhone: 'SEED_ADMIN_PHONE',
  adminEmail: 'SEED_ADMIN_EMAIL',
  adminPassword: 'SEED_ADMIN_PASSWORD',
} as const;

type SeedField = keyof typeof SEED_ENV_VARS;

export const seedInputSchema = z.strictObject({
  companyName: z.string().trim().min(1, 'must not be empty').max(120, 'must be at most 120 characters'),
  adminName: z.string().trim().min(1, 'must not be empty').max(120, 'must be at most 120 characters'),
  adminPhone: e164PhoneSchema,
  adminEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, 'must be at most 254 characters')
    .pipe(z.email('must be a valid email address')),
  // bcrypt only uses the first 72 bytes, so longer passwords are rejected instead of truncated.
  adminPassword: z
    .string()
    .min(12, 'must be at least 12 characters')
    .max(72, 'must be at most 72 characters'),
});

export type SeedInput = z.infer<typeof seedInputSchema>;

export interface SeedResult {
  companyId: string;
  adminId: string;
  leadStatusCount: number;
}

function variableFor(field: PropertyKey | undefined): string {
  const key = (Object.keys(SEED_ENV_VARS) as SeedField[]).find((candidate) => candidate === field);
  return key ? SEED_ENV_VARS[key] : 'input';
}

/** Validates raw input. Error details hold variable names and messages only, never values. */
function validateSeedInput(raw: unknown): SeedInput {
  const parsed = seedInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError('Invalid seed input', {
      issues: parsed.error.issues.map((issue) => ({
        variable: variableFor(issue.path[0]),
        message: issue.message,
      })),
    });
  }
  return parsed.data;
}

/** Reads and validates the seed input from environment variables (for the CLI). */
export function parseSeedInput(source: Record<string, string | undefined>): SeedInput {
  const missing = (Object.values(SEED_ENV_VARS) as string[]).filter((name) => {
    const value = source[name];
    return value === undefined || value.trim() === '';
  });
  if (missing.length > 0) {
    throw new ValidationError('Missing required seed environment variables', { missing });
  }

  return validateSeedInput({
    companyName: source[SEED_ENV_VARS.companyName],
    adminName: source[SEED_ENV_VARS.adminName],
    adminPhone: source[SEED_ENV_VARS.adminPhone],
    adminEmail: source[SEED_ENV_VARS.adminEmail],
    adminPassword: source[SEED_ENV_VARS.adminPassword],
  });
}

/**
 * Creates the first company, its first admin and the default lead statuses in ONE transaction,
 * so a failure leaves nothing behind. Refuses (409 ALREADY_SEEDED) if any company already exists.
 *
 * The company document has no tenant plugin, so it is created first. The user and lead statuses
 * are then written inside that company's tenant context, which means this needs no system mode.
 */
export async function seedFirstCompany(rawInput: unknown): Promise<SeedResult> {
  const input = validateSeedInput(rawInput);

  // Hash outside the transaction so the transaction stays short.
  const passwordHash = await bcrypt.hash(input.adminPassword, env.BCRYPT_ROUNDS);

  return mongoose.connection.transaction(async (session) => {
    if (await CompanyModel.exists({}).session(session)) {
      throw new ConflictError(
        'ALREADY_SEEDED',
        'A company already exists in this database; seeding was refused',
      );
    }

    const company = await new CompanyModel({ name: input.companyName }).save({ session });
    const companyId = company._id.toString();

    return runWithTenant(companyId, async () => {
      const admin = await new UserModel({
        name: input.adminName,
        phone: input.adminPhone,
        email: input.adminEmail,
        passwordHash,
        role: 'admin',
        isActive: true,
      }).save({ session });

      await LeadStatusModel.create(
        DEFAULT_LEAD_STATUSES.map((name, position) => ({ name, position })),
        { session, ordered: true },
      );

      return {
        companyId,
        adminId: admin._id.toString(),
        leadStatusCount: DEFAULT_LEAD_STATUSES.length,
      };
    });
  });
}