import { describe, it, expect, beforeAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { runWithTenant } from '../src/db/tenant-context';
import { ValidationError } from '../src/errors/app-error';
import { CompanyModel } from '../src/models/company.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { RefreshTokenModel } from '../src/models/refresh-token.model';
import { UserModel } from '../src/models/user.model';
import {
  DEFAULT_LEAD_STATUSES,
  parseSeedInput,
  seedFirstCompany,
} from '../src/services/seed.service';

const PASSWORD = 'CorrectHorse-Battery9';

const VALID = {
  companyName: 'Acme Sales',
  adminName: 'First Admin',
  adminPhone: '9800000501', // no country code: normalised with the default country (IN)
  adminEmail: 'First.Admin@Example.com',
  adminPassword: PASSWORD,
};

const VALID_ENV = {
  SEED_COMPANY_NAME: 'Acme Sales',
  SEED_ADMIN_NAME: 'First Admin',
  SEED_ADMIN_PHONE: '9800000501',
  SEED_ADMIN_EMAIL: 'First.Admin@Example.com',
  SEED_ADMIN_PASSWORD: PASSWORD,
};

function capture(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the function to throw');
}

async function counts(): Promise<{ companies: number; users: number; statuses: number }> {
  return {
    companies: await CompanyModel.collection.countDocuments({}),
    users: await UserModel.collection.countDocuments({}),
    statuses: await LeadStatusModel.collection.countDocuments({}),
  };
}

describe('Phase 2 F: seed script', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      LeadStatusModel.syncIndexes(),
      RefreshTokenModel.syncIndexes(),
    ]);
    app = createApp();
  });

  it('creates the company and an active admin with normalised phone and email', async () => {
    const result = await seedFirstCompany(VALID);

    const company = await CompanyModel.findById(result.companyId).lean();
    expect(company?.name).toBe('Acme Sales');
    expect(company?.plan).toBe('free');

    const users = await runWithTenant(result.companyId, () => UserModel.find().lean().exec());
    expect(users).toHaveLength(1);
    const admin = users[0];
    expect(admin).toMatchObject({
      name: 'First Admin',
      phone: '+919800000501',
      email: 'first.admin@example.com',
      role: 'admin',
      isActive: true,
    });
    expect(admin?.managerId).toBeUndefined();
    expect(String(admin?.companyId)).toBe(result.companyId);
    expect(String(admin?._id)).toBe(result.adminId);
  });

  it('stores a bcrypt hash, never the plaintext, and returns only ids', async () => {
    const result = await seedFirstCompany(VALID);

    expect(Object.keys(result).sort()).toEqual(['adminId', 'companyId', 'leadStatusCount']);

    const raw = await UserModel.collection.findOne({ email: 'first.admin@example.com' });
    const stored = String(raw?.passwordHash);
    expect(stored.startsWith('$2')).toBe(true);
    expect(stored).not.toContain(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, stored)).toBe(true);
  });

  it('creates the six default lead statuses in order for the new company', async () => {
    const result = await seedFirstCompany(VALID);

    const statuses = await runWithTenant(result.companyId, () =>
      LeadStatusModel.find().sort({ position: 1 }).lean().exec(),
    );
    expect(statuses.map((status) => status.name)).toEqual([
      'New',
      'Contacted',
      'Interested',
      'Follow-up',
      'Won',
      'Lost',
    ]);
    expect(statuses.map((status) => status.name)).toEqual([...DEFAULT_LEAD_STATUSES]);
    expect(statuses.map((status) => status.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(statuses.every((status) => String(status.companyId) === result.companyId)).toBe(true);
    expect(result.leadStatusCount).toBe(6);
  });

  it('lets the seeded admin sign in with email and password and call the Users API', async () => {
    const result = await seedFirstCompany(VALID);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: VALID.adminEmail, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(typeof login.body.accessToken).toBe('string');
    expect(login.body.user.role).toBe('admin');
    expect(login.body.user.companyId).toBe(result.companyId);

    const list = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].id).toBe(result.adminId);
    expect(JSON.stringify(list.body)).not.toContain('passwordHash');
  });

  it('refuses with 409 ALREADY_SEEDED when a company already exists and changes nothing', async () => {
    await CompanyModel.create({ name: 'Existing Co' });

    await expect(seedFirstCompany(VALID)).rejects.toMatchObject({
      code: 'ALREADY_SEEDED',
      statusCode: 409,
    });
    expect(await counts()).toEqual({ companies: 1, users: 0, statuses: 0 });
  });

  it('refuses a second run and leaves the first seed intact', async () => {
    await seedFirstCompany(VALID);

    await expect(
      seedFirstCompany({ ...VALID, companyName: 'Second Co', adminEmail: 'other@example.com' }),
    ).rejects.toMatchObject({ code: 'ALREADY_SEEDED', statusCode: 409 });
    expect(await counts()).toEqual({ companies: 1, users: 1, statuses: 6 });
  });

  it('rolls everything back if a later write fails (company is not left behind)', async () => {
    // An orphan user (no company) already owns the email, so the admin insert hits the
    // unique email index after the company has been written inside the transaction.
    await UserModel.collection.insertOne({
      companyId: new mongoose.Types.ObjectId(),
      name: 'Orphan',
      phone: '+919800000999',
      email: 'first.admin@example.com',
      role: 'rep',
      isActive: true,
    });

    await expect(seedFirstCompany(VALID)).rejects.toThrow();
    expect(await counts()).toEqual({ companies: 0, users: 1, statuses: 0 });
  });

  it('keeps the seeded data invisible to another company (tenant isolation)', async () => {
    const result = await seedFirstCompany(VALID);
    const other = await CompanyModel.create({ name: 'Other Co' });
    const otherId = other._id.toString();

    const otherUsers = await runWithTenant(otherId, () => UserModel.find().lean().exec());
    const otherStatuses = await runWithTenant(otherId, () => LeadStatusModel.find().lean().exec());
    expect(otherUsers).toHaveLength(0);
    expect(otherStatuses).toHaveLength(0);

    const ownUsers = await runWithTenant(result.companyId, () => UserModel.find().lean().exec());
    const ownStatuses = await runWithTenant(result.companyId, () =>
      LeadStatusModel.find().lean().exec(),
    );
    expect(ownUsers).toHaveLength(1);
    expect(ownStatuses).toHaveLength(6);
  });

  const INVALID_CASES: Array<[string, Record<string, unknown>]> = [
    ['a password shorter than 12 characters', { adminPassword: 'Sh0rt!pw' }],
    ['a password longer than 72 characters', { adminPassword: 'a'.repeat(73) }],
    ['an invalid phone number', { adminPhone: '123' }],
    ['an invalid email', { adminEmail: 'not-an-email' }],
    ['an empty company name', { companyName: '' }],
    ['a blank admin name', { adminName: '   ' }],
    ['an unknown key', { extra: 'x' }],
  ];

  for (const [label, override] of INVALID_CASES) {
    it(`rejects ${label} with 400 VALIDATION_ERROR and creates nothing`, async () => {
      await expect(seedFirstCompany({ ...VALID, ...override })).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        statusCode: 400,
      });
      expect(await counts()).toEqual({ companies: 0, users: 0, statuses: 0 });
    });
  }

  it('parseSeedInput maps and normalises the environment variables', () => {
    expect(parseSeedInput({ ...VALID_ENV, SEED_COMPANY_NAME: '  Acme Sales  ' })).toEqual({
      companyName: 'Acme Sales',
      adminName: 'First Admin',
      adminPhone: '+919800000501',
      adminEmail: 'first.admin@example.com',
      adminPassword: PASSWORD,
    });
  });

  it('parseSeedInput lists missing variable names and never echoes the password', () => {
    const error = capture(() =>
      parseSeedInput({ SEED_COMPANY_NAME: 'Acme', SEED_ADMIN_PASSWORD: PASSWORD }),
    );
    expect(error).toBeInstanceOf(ValidationError);
    const validation = error as ValidationError;
    expect(validation.details).toEqual({
      missing: ['SEED_ADMIN_NAME', 'SEED_ADMIN_PHONE', 'SEED_ADMIN_EMAIL'],
    });
    expect(JSON.stringify({ message: validation.message, details: validation.details })).not.toContain(
      PASSWORD,
    );
  });

  it('parseSeedInput names the bad variable but never echoes a weak password', () => {
    const weak = 'Sh0rt!pw';
    const error = capture(() => parseSeedInput({ ...VALID_ENV, SEED_ADMIN_PASSWORD: weak }));
    expect(error).toBeInstanceOf(ValidationError);
    const validation = error as ValidationError;
    const serialised = JSON.stringify({ message: validation.message, details: validation.details });
    expect(serialised).toContain('SEED_ADMIN_PASSWORD');
    expect(serialised).not.toContain(weak);
  });
});