import { describe, it, expect, beforeAll, beforeEach } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { MAX_EXCLUDED_NUMBERS } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { CompanyModel } from '../src/models/company.model';
import { UserModel } from '../src/models/user.model';

// Valid Indian mobile numbers: +919 followed by 9 digits.
function numbers(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `+919${String(100000000 + i)}`);
}

describe('Phase 2 D: users.excludedNumbers (schema only)', () => {
  let app: ReturnType<typeof createApp>;
  let companyAId: string;
  let companyBId: string;

  beforeAll(async () => {
    await Promise.all([CompanyModel.syncIndexes(), UserModel.syncIndexes()]);
    app = createApp();
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Excl Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Excl Beta', plan: 'starter' });
    companyAId = companyA._id.toString();
    companyBId = companyB._id.toString();
  });

  const createRep = (companyId: string, phone: string, excludedNumbers?: string[]) =>
    runWithTenant(companyId, () =>
      UserModel.create({
        name: 'Rep',
        phone,
        role: 'rep',
        ...(excludedNumbers ? { excludedNumbers } : {}),
      }),
    );

  it('defaults to an empty array', async () => {
    const user = await createRep(companyAId, '+919800000501');
    expect(user.excludedNumbers).toEqual([]);
  });

  it('normalises to E.164 and silently removes duplicates', async () => {
    const user = await createRep(companyAId, '+919800000502', [
      '98765 43210',
      '+919876543210',
      '+91 98765 43211',
    ]);
    expect(user.excludedNumbers).toEqual(['+919876543210', '+919876543211']);
  });

  it('rejects an invalid number', async () => {
    await expect(
      createRep(companyAId, '+919800000503', ['+919876543210', '12345']),
    ).rejects.toThrow(mongoose.Error.ValidationError);
  });

  it('allows exactly 500 numbers and rejects 501', async () => {
    const ok = await createRep(companyAId, '+919800000504', numbers(MAX_EXCLUDED_NUMBERS));
    expect(ok.excludedNumbers).toHaveLength(MAX_EXCLUDED_NUMBERS);

    await expect(
      createRep(companyAId, '+919800000505', numbers(MAX_EXCLUDED_NUMBERS + 1)),
    ).rejects.toThrow(mongoose.Error.ValidationError);
  });

  it('stays tenant-scoped: another company cannot read it', async () => {
    const user = await createRep(companyAId, '+919800000506', ['+919876543210']);

    const fromB = await runWithTenant(companyBId, () =>
      UserModel.findById(user._id).select('excludedNumbers').lean().exec(),
    );
    expect(fromB).toBeNull();

    const fromA = await runWithTenant(companyAId, () =>
      UserModel.findById(user._id).select('excludedNumbers').lean().exec(),
    );
    expect(fromA?.excludedNumbers).toEqual(['+919876543210']);
  });

  it('is never returned by the Users API and cannot be set through it', async () => {
    const admin = await runWithTenant(companyAId, () =>
      UserModel.create({ name: 'Admin', phone: '+919800000507', role: 'admin' }),
    );
    await createRep(companyAId, '+919800000508', ['+919876543210']);

    const token = jwt.sign(
      {
        sub: admin._id.toString(),
        companyId: companyAId,
        role: 'admin',
        type: 'access',
      },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: 900 },
    );

    const list = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).not.toContain('excludedNumbers');
    expect(JSON.stringify(list.body)).not.toContain('+919876543210');

    const patch = await request(app)
      .patch(`/api/v1/users/${admin._id.toString()}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ excludedNumbers: ['+919876543210'] });
    expect(patch.status).toBe(400);
    expect(patch.body.code).toBe('VALIDATION_ERROR');
  });
});