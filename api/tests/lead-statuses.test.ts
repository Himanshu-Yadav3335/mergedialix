import { describe, it, expect, beforeAll, beforeEach } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { CompanyModel } from '../src/models/company.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { UserModel } from '../src/models/user.model';

const BASE = '/api/v1/lead-statuses';

async function makeUser(
  companyId: string,
  name: string,
  phone: string,
  role: UserRole,
) {
  return runWithTenant(companyId, () =>
    UserModel.create({
      name,
      phone,
      role,
      isActive: true,
    }),
  );
}
type TestUser = Awaited<ReturnType<typeof makeUser>>;

function tokenFor(user: TestUser): string {
  return jwt.sign(
    {
      sub: user._id.toString(),
      companyId: user.companyId.toString(),
      role: user.role,
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    { algorithm: 'HS256', expiresIn: 900 },
  );
}

describe('Step 3: Lead Statuses API', () => {
  let app: ReturnType<typeof createApp>;
  let companyAId: string;
  let companyBId: string;
  let adminA: TestUser;
  let managerA: TestUser;
  let repA: TestUser;
  let adminB: TestUser;

  function callGet(url: string, user?: TestUser) {
    const req = request(app).get(url);
    return user ? req.set('Authorization', `Bearer ${tokenFor(user)}`) : req;
  }

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      LeadStatusModel.syncIndexes(),
    ]);
    app = createApp();
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Statuses Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Statuses Beta', plan: 'starter' });
    companyAId = companyA._id.toString();
    companyBId = companyB._id.toString();

    adminA = await makeUser(companyAId, 'Admin A', '+919800003501', 'admin');
    managerA = await makeUser(companyAId, 'Manager A', '+919800003502', 'manager');
    repA = await makeUser(companyAId, 'Rep A', '+919800003503', 'rep');
    adminB = await makeUser(companyBId, 'Admin B', '+919800003601', 'admin');

    // Insert out of position order to verify ascending position sort.
    await runWithTenant(companyAId, async () => {
      await LeadStatusModel.create({ name: 'Won', position: 2 });
      await LeadStatusModel.create({ name: 'New', position: 0 });
      await LeadStatusModel.create({ name: 'Contacted', position: 1 });
    });

    await runWithTenant(companyBId, async () => {
      await LeadStatusModel.create({ name: 'Beta Only', position: 0 });
    });
  });

  it('rejects unauthenticated requests with 401 MISSING_TOKEN', async () => {
    const res = await callGet(BASE);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('MISSING_TOKEN');
  });

  it('allows rep, manager, and admin to read statuses ordered by position ascending', async () => {
    for (const user of [repA, managerA, adminA]) {
      const res = await callGet(BASE, user);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(3);
      expect(res.body.items.map((item: { name: string }) => item.name)).toEqual([
        'New',
        'Contacted',
        'Won',
      ]);
      expect(res.body.items.map((item: { position: number }) => item.position)).toEqual([0, 1, 2]);
      expect(res.body.items[0]).toEqual({
        id: expect.any(String),
        companyId: companyAId,
        name: 'New',
        position: 0,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    }
  });

  it('isolates statuses across tenants', async () => {
    const resA = await callGet(BASE, adminA);
    expect(resA.status).toBe(200);
    expect(
      resA.body.items.every((item: { companyId: string }) => item.companyId === companyAId),
    ).toBe(true);
    expect(resA.body.items.map((item: { name: string }) => item.name)).not.toContain('Beta Only');

    const resB = await callGet(BASE, adminB);
    expect(resB.status).toBe(200);
    expect(resB.body.items).toHaveLength(1);
    expect(resB.body.items[0]?.name).toBe('Beta Only');
    expect(resB.body.items[0]?.companyId).toBe(companyBId);
  });

  it('rejects unknown query fields (including companyId) with 400 VALIDATION_ERROR', async () => {
    const withCompanyId = await callGet(`${BASE}?companyId=${companyBId}`, repA);
    expect(withCompanyId.status).toBe(400);
    expect(withCompanyId.body.code).toBe('VALIDATION_ERROR');

    const withLimit = await callGet(`${BASE}?limit=10`, adminA);
    expect(withLimit.status).toBe(400);
    expect(withLimit.body.code).toBe('VALIDATION_ERROR');
  });
});
