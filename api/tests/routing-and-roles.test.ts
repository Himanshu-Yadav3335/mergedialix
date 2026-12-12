import { describe, it, expect, beforeAll, beforeEach, jest } from '@jest/globals';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Types } from 'mongoose';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { ForbiddenError, TenantContextError, UnauthorizedError } from '../src/errors/app-error';
import { requireRole } from '../src/middleware/require-role.middleware';
import { CompanyModel } from '../src/models/company.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { LeadModel } from '../src/models/lead.model';
import { UserModel } from '../src/models/user.model';
import {
  buildOwnerScopeFilter,
  canAccessOwner,
  getTeamUserIds,
  type ScopeAuth,
} from '../src/services/role-scope.service';
import { asyncHandler } from '../src/utils/async-handler';

async function makeUser(
  companyId: string,
  name: string,
  phone: string,
  role: UserRole,
  opts: { managerId?: Types.ObjectId; isActive?: boolean } = {},
) {
  return runWithTenant(companyId, () =>
    UserModel.create({
      name,
      phone,
      role,
      isActive: opts.isActive ?? true,
      ...(opts.managerId ? { managerId: opts.managerId } : {}),
    }),
  );
}
type TestUser = Awaited<ReturnType<typeof makeUser>>;

async function makeLead(
  companyId: string,
  statusId: Types.ObjectId,
  ownerId: Types.ObjectId,
  name: string,
  phone: string,
) {
  return runWithTenant(companyId, () =>
    LeadModel.create({ ownerId, statusId, name, phone, createdBy: ownerId }),
  );
}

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

function authOf(user: TestUser): ScopeAuth {
  return {
    userId: user._id.toString(),
    companyId: user.companyId.toString(),
    role: user.role,
  };
}

interface Seed {
  companyAId: string;
  companyBId: string;
  adminA: TestUser;
  managerA: TestUser;
  repA1: TestUser; // direct report of managerA
  repA2: TestUser; // direct report of managerA, inactive
  repA3: TestUser; // same company, NOT a report of managerA
  adminB: TestUser;
  repB: TestUser; // company B user whose managerId points at managerA (cross-tenant poisoning)
}

describe('Phase 2 A+B: secure-by-default routing, requireRole, role scope', () => {
  let app: ReturnType<typeof createApp>;
  let s: Seed;

  function get(url: string, user?: TestUser) {
    const req = request(app).get(url);
    return user ? req.set('Authorization', `Bearer ${tokenFor(user)}`) : req;
  }

  function leadNames(res: { body: { leads: Array<{ name: string }> } }): string[] {
    return res.body.leads.map((lead) => lead.name).sort();
  }

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      LeadStatusModel.syncIndexes(),
      LeadModel.syncIndexes(),
    ]);

    app = createApp({
      mountExtraRoutes: (apiV1) => {
        // No middleware on purpose: the guard in createApp must protect it.
        apiV1.get('/_test/ping', (_req, res) => {
          res.status(200).json({ ok: true });
        });

        apiV1.get('/_test/admin-only', requireRole('admin'), (req, res) => {
          res.status(200).json({ companyId: req.companyId, role: req.role });
        });

        apiV1.get('/_test/manager-or-admin', requireRole('manager', 'admin'), (req, res) => {
          res.status(200).json({ companyId: req.companyId, role: req.role });
        });

        apiV1.get(
          '/_test/leads',
          asyncHandler(async (req, res) => {
            const auth = req.auth;
            if (!auth) {
              throw new UnauthorizedError();
            }
            const scope = await buildOwnerScopeFilter(auth, 'ownerId');
            // A client-supplied companyId must be overridden by the tenant plugin.
            const spoof =
              typeof req.query.companyId === 'string' ? { companyId: req.query.companyId } : {};
            const leads = await LeadModel.find({ ...scope, ...spoof })
              .select('_id name companyId')
              .lean()
              .exec();
            res.status(200).json({ leads });
          }),
        );
      },
    });
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Scope Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Scope Beta', plan: 'starter' });
    const companyAId = companyA._id.toString();
    const companyBId = companyB._id.toString();

    const adminA = await makeUser(companyAId, 'Admin A', '+919800000101', 'admin');
    const managerA = await makeUser(companyAId, 'Manager A', '+919800000102', 'manager');
    const repA1 = await makeUser(companyAId, 'Rep A1', '+919800000103', 'rep', {
      managerId: managerA._id,
    });
    const repA2 = await makeUser(companyAId, 'Rep A2', '+919800000104', 'rep', {
      managerId: managerA._id,
      isActive: false,
    });
    const repA3 = await makeUser(companyAId, 'Rep A3', '+919800000105', 'rep');

    const adminB = await makeUser(companyBId, 'Admin B', '+919800000201', 'admin');
    const repB = await makeUser(companyBId, 'Rep B', '+919800000202', 'rep', {
      managerId: managerA._id,
    });

    const statusA = await runWithTenant(companyAId, () =>
      LeadStatusModel.create({ name: 'New', position: 0 }),
    );
    const statusB = await runWithTenant(companyBId, () =>
      LeadStatusModel.create({ name: 'New', position: 0 }),
    );

    await makeLead(companyAId, statusA._id, adminA._id, 'lead-admin', '+919810000101');
    await makeLead(companyAId, statusA._id, managerA._id, 'lead-manager', '+919810000102');
    await makeLead(companyAId, statusA._id, repA1._id, 'lead-rep1', '+919810000103');
    await makeLead(companyAId, statusA._id, repA2._id, 'lead-rep2-inactive', '+919810000104');
    await makeLead(companyAId, statusA._id, repA3._id, 'lead-rep3', '+919810000105');

    await makeLead(companyBId, statusB._id, repB._id, 'lead-b-rep', '+919810000201');
    // Company B lead whose ownerId points at a company A user.
    await makeLead(companyBId, statusB._id, managerA._id, 'lead-b-poisoned', '+919810000202');

    s = { companyAId, companyBId, adminA, managerA, repA1, repA2, repA3, adminB, repB };
  });

  describe('secure-by-default routing', () => {
    it('protects routes mounted via mountExtraRoutes without per-route middleware', async () => {
      const noToken = await get('/api/v1/_test/ping');
      expect(noToken.status).toBe(401);
      expect(noToken.body.code).toBe('MISSING_TOKEN');

      const withToken = await get('/api/v1/_test/ping', s.repA1);
      expect(withToken.status).toBe(200);
      expect(withToken.body).toEqual({ ok: true });
    });

    it('returns 401 for unknown /api/v1 paths without a token and 404 with one', async () => {
      const noToken = await get('/api/v1/does-not-exist');
      expect(noToken.status).toBe(401);
      expect(noToken.body.code).toBe('MISSING_TOKEN');

      const withToken = await get('/api/v1/does-not-exist', s.adminA);
      expect(withToken.status).toBe(404);
      expect(withToken.body.code).toBe('ROUTE_NOT_FOUND');
    });

    it('keeps /health and /auth/* public', async () => {
      const health = await request(app).get('/health');
      expect(health.status).toBe(200);

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@nowhere.test', password: 'whatever-123' });
      expect(login.status).toBe(401);
      expect(login.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('rejects an unexpired JWT of a deactivated user on guarded routes (AUTH-4)', async () => {
      const token = tokenFor(s.repA1);
      const before = await request(app)
        .get('/api/v1/_test/ping')
        .set('Authorization', `Bearer ${token}`);
      expect(before.status).toBe(200);

      await runWithTenant(s.companyAId, () =>
        UserModel.updateOne({ _id: s.repA1._id }, { $set: { isActive: false } }).exec(),
      );

      const after = await request(app)
        .get('/api/v1/_test/ping')
        .set('Authorization', `Bearer ${token}`);
      expect(after.status).toBe(403);
      expect(after.body.code).toBe('ACCOUNT_DEACTIVATED');
    });

    it('ignores a spoofed companyId in the query string', async () => {
      const res = await get(`/api/v1/_test/leads?companyId=${s.companyBId}`, s.adminA);
      expect(res.status).toBe(200);
      expect(leadNames(res)).toEqual(
        ['lead-admin', 'lead-manager', 'lead-rep1', 'lead-rep2-inactive', 'lead-rep3'].sort(),
      );
      for (const lead of res.body.leads as Array<{ companyId: string }>) {
        expect(lead.companyId).toBe(s.companyAId);
      }
    });
  });

  describe('requireRole', () => {
    it('allows only admin on an admin-only route', async () => {
      expect((await get('/api/v1/_test/admin-only', s.adminA)).status).toBe(200);

      const manager = await get('/api/v1/_test/admin-only', s.managerA);
      expect(manager.status).toBe(403);
      expect(manager.body).toEqual({
        code: 'INSUFFICIENT_ROLE',
        message: expect.any(String),
        details: null,
      });
      expect(manager.body.stack).toBeUndefined();

      expect((await get('/api/v1/_test/admin-only', s.repA1)).status).toBe(403);
      expect((await get('/api/v1/_test/admin-only')).status).toBe(401);
    });

    it('allows manager and admin but not rep on a manager-or-admin route', async () => {
      expect((await get('/api/v1/_test/manager-or-admin', s.managerA)).status).toBe(200);
      expect((await get('/api/v1/_test/manager-or-admin', s.adminA)).status).toBe(200);

      const rep = await get('/api/v1/_test/manager-or-admin', s.repA1);
      expect(rep.status).toBe(403);
      expect(rep.body.code).toBe('INSUFFICIENT_ROLE');
    });

    it('never exposes the other company: a company B admin sees only company B data', async () => {
      const adminRoute = await get('/api/v1/_test/admin-only', s.adminB);
      expect(adminRoute.status).toBe(200);
      expect(adminRoute.body.companyId).toBe(s.companyBId);

      const leads = await get('/api/v1/_test/leads', s.adminB);
      expect(leads.status).toBe(200);
      expect(leadNames(leads)).toEqual(['lead-b-poisoned', 'lead-b-rep'].sort());
    });

    it('fails closed without auth context and returns 403 for a disallowed role (unit)', () => {
      const middleware = requireRole('admin');

      const next1 = jest.fn();
      middleware({} as Request, {} as Response, next1 as unknown as NextFunction);
      expect(next1.mock.calls[0]?.[0]).toBeInstanceOf(UnauthorizedError);

      const next2 = jest.fn();
      middleware(
        { auth: { userId: 'u', companyId: 'c', role: 'rep' } } as unknown as Request,
        {} as Response,
        next2 as unknown as NextFunction,
      );
      const err = next2.mock.calls[0]?.[0];
      expect(err).toBeInstanceOf(ForbiddenError);
      expect((err as ForbiddenError).code).toBe('INSUFFICIENT_ROLE');
    });

    it('refuses to build a requireRole guard with no roles', () => {
      expect(() => requireRole()).toThrow(/at least one role/);
    });
  });

  describe('role scope helpers', () => {
    it('rep sees only own leads', async () => {
      const res = await get('/api/v1/_test/leads', s.repA1);
      expect(res.status).toBe(200);
      expect(leadNames(res)).toEqual(['lead-rep1']);
    });

    it('manager sees own and direct reports (including inactive) but not other reps or other tenants', async () => {
      const res = await get('/api/v1/_test/leads', s.managerA);
      expect(res.status).toBe(200);
      expect(leadNames(res)).toEqual(['lead-manager', 'lead-rep1', 'lead-rep2-inactive'].sort());
    });

    it('admin sees the whole company and nothing from another company', async () => {
      const res = await get('/api/v1/_test/leads', s.adminA);
      expect(res.status).toBe(200);
      expect(leadNames(res)).toEqual(
        ['lead-admin', 'lead-manager', 'lead-rep1', 'lead-rep2-inactive', 'lead-rep3'].sort(),
      );
    });

    it('team ids ignore a company B user whose managerId points at a company A manager', async () => {
      const ids = await runWithTenant(s.companyAId, () => getTeamUserIds(authOf(s.managerA)));
      expect(ids.map(String).sort()).toEqual(
        [s.managerA._id, s.repA1._id, s.repA2._id].map(String).sort(),
      );
      expect(ids.map(String)).not.toContain(s.repB._id.toString());
    });

    it('canAccessOwner follows role scope and never crosses tenants', async () => {
      const repAllowed = await runWithTenant(s.companyAId, () =>
        canAccessOwner(authOf(s.repA1), s.repA1._id),
      );
      const repDenied = await runWithTenant(s.companyAId, () =>
        canAccessOwner(authOf(s.repA1), s.repA3._id),
      );
      expect(repAllowed).toBe(true);
      expect(repDenied).toBe(false);

      const manager = authOf(s.managerA);
      const check = (id: string | Types.ObjectId) =>
        runWithTenant(s.companyAId, () => canAccessOwner(manager, id));
      expect(await check(s.managerA._id)).toBe(true);
      expect(await check(s.repA1._id)).toBe(true);
      expect(await check(s.repA2._id)).toBe(true);
      expect(await check(s.repA3._id)).toBe(false);
      expect(await check(s.adminA._id)).toBe(false);
      expect(await check(s.repB._id)).toBe(false); // company B user, managerId points at managerA
      expect(await check('not-an-object-id')).toBe(false);

      const adminAllowed = await runWithTenant(s.companyAId, () =>
        canAccessOwner(authOf(s.adminA), s.repA3._id),
      );
      expect(adminAllowed).toBe(true);
    });

    it('matches nothing for an unexpected role value', async () => {
      const ghost = { ...authOf(s.repA1), role: 'ghost' as UserRole };
      const filter = await runWithTenant(s.companyAId, () =>
        buildOwnerScopeFilter(ghost, 'ownerId'),
      );
      const rows = await runWithTenant(s.companyAId, () => LeadModel.find(filter).lean().exec());
      expect(rows).toHaveLength(0);
      expect(
        await runWithTenant(s.companyAId, () => canAccessOwner(ghost, s.repA1._id)),
      ).toBe(false);
    });

    it('throws TenantContextError when used without tenant context', async () => {
      await expect(getTeamUserIds(authOf(s.managerA))).rejects.toThrow(TenantContextError);
    });
  });
});