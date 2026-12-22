import { describe, it, expect, beforeAll, beforeEach, afterEach, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { CompanyModel } from '../src/models/company.model';
import { RefreshTokenModel } from '../src/models/refresh-token.model';
import { UserModel } from '../src/models/user.model';

const BASE = '/api/v1/users';
const SECRET_HASH = 'secret-hash-value-never-exposed';

async function makeUser(
  companyId: string,
  name: string,
  phone: string,
  role: UserRole,
  opts: { managerId?: mongoose.Types.ObjectId; isActive?: boolean } = {},
) {
  return runWithTenant(companyId, () =>
    UserModel.create({
      name,
      phone,
      role,
      passwordHash: SECRET_HASH,
      isActive: opts.isActive ?? true,
      ...(opts.managerId ? { managerId: opts.managerId } : {}),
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

interface Seed {
  companyAId: string;
  companyBId: string;
  adminA: TestUser;
  adminA2: TestUser;
  managerA: TestUser;
  repA1: TestUser; // report of managerA
  repA2: TestUser; // report of managerA, inactive
  repA3: TestUser; // not a report of managerA
  adminB: TestUser;
  repB: TestUser;
}

describe('Phase 2 C: Users API', () => {
  let app: ReturnType<typeof createApp>;
  let s: Seed;

  function call(method: 'get' | 'post' | 'patch', url: string, user?: TestUser) {
    const req = request(app)[method](url);
    return user ? req.set('Authorization', `Bearer ${tokenFor(user)}`) : req;
  }

  function names(res: { body: { items: Array<{ name: string }> } }): string[] {
    return res.body.items.map((item) => item.name).sort();
  }

  const idOf = (user: TestUser): string => user._id.toString();

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      RefreshTokenModel.syncIndexes(),
    ]);
    app = createApp();
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Users Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Users Beta', plan: 'starter' });
    const companyAId = companyA._id.toString();
    const companyBId = companyB._id.toString();

    const adminA = await makeUser(companyAId, 'Admin A', '+919800000301', 'admin');
    const adminA2 = await makeUser(companyAId, 'Admin A2', '+919800000302', 'admin');
    const managerA = await makeUser(companyAId, 'Manager A', '+919800000303', 'manager');
    const repA1 = await makeUser(companyAId, 'Rep A1', '+919800000304', 'rep', {
      managerId: managerA._id,
    });
    const repA2 = await makeUser(companyAId, 'Rep A2', '+919800000305', 'rep', {
      managerId: managerA._id,
      isActive: false,
    });
    const repA3 = await makeUser(companyAId, 'Rep A3', '+919800000306', 'rep');
    const adminB = await makeUser(companyBId, 'Admin B', '+919800000401', 'admin');
    const repB = await makeUser(companyBId, 'Rep B', '+919800000402', 'rep');

    s = { companyAId, companyBId, adminA, adminA2, managerA, repA1, repA2, repA3, adminB, repB };
  });

  describe('member invitations', () => {
    const email = 'member@example.org';
    const password = 'synthetic-test-password';
    const accept = (token: string, extra = {}) =>
      request(app).post('/api/v1/auth/accept-invitation').send({ token, email, password, ...extra });
    const issue = (id: string, actor = s.adminA) =>
      call('post', BASE + '/' + id + '/invite', actor).send({ email });

    async function setup() {
      const { body } = await call('post', BASE, s.adminA).send({
        name: 'Member', phone: '+14155552671', role: 'rep', email,
      }).expect(201);
      expect(body.invitationStatus).toBe('ready');
      const invitation = await issue(body.id).expect(201);
      expect(invitation.headers['cache-control']).toBe('no-store');
      return { id: body.id as string, token: invitation.body.token as string };
    }

    describe('email delivery', () => {
      const send = (id: string, actor = s.adminA, address = email) =>
        call('post', BASE + '/' + id + '/invite', actor).send({ email: address, sendEmail: true });

      beforeEach(() => {
        jest.replaceProperty(env, 'invitationEmail', {
          apiKey: 'test-only', from: 'team@example.org', origin: 'https://dashboard.example.org',
        });
        jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('simulated timeout'));
      });

      afterEach(() => { jest.restoreAllMocks(); });

      it('queues one branded email with the same single-use link as the manual fallback', async () => {
        const fetchMock = jest.mocked(globalThis.fetch);
        fetchMock.mockResolvedValueOnce(Response.json({ id: 'sample-id' }));
        const { id, token } = await setup();
        expect(fetchMock).not.toHaveBeenCalled();
        const result = await send(id).expect(201);
        expect(result.body.emailStatus).toBe('queued');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [endpoint, init] = fetchMock.mock.calls[0]!;
        expect(endpoint).toBe('https://api.resend.com/emails');
        const message = JSON.parse(String(init?.body));
        expect(message.to).toEqual([email]);
        expect(message.from).toBe('Mergedialix <team@example.org>');
        const link = 'https://dashboard.example.org/invite#' + result.body.token;
        expect(message.text).toContain(link);
        expect(message.html).toContain('href="' + link + '"');
        expect(message.html).toContain('Set password');
        await accept(token).expect(403);
        await accept(result.body.token).expect(204);
      });

      it('blocks foreign admins, managers, address substitution and client-supplied origins', async () => {
        const { id } = await setup();
        await send(id, s.adminB).expect(404);
        await send(id, s.managerA).expect(403);
        await send(id, s.adminA, 'other@example.org').expect(409);
        await call('post', BASE + '/' + id + '/invite', s.adminA)
          .send({ email, sendEmail: true, origin: 'https://other.example.org' }).expect(400);
        expect(globalThis.fetch).not.toHaveBeenCalled();
      });

      it('keeps the previous invitation valid when email is not configured', async () => {
        const { id, token } = await setup();
        jest.replaceProperty(env, 'invitationEmail', { apiKey: '', from: '', origin: '' });
        await send(id).expect(503);
        expect(globalThis.fetch).not.toHaveBeenCalled();
        await accept(token).expect(204);
      });

      it('handles rejection and timeout without leaking provider errors or losing the link', async () => {
        const { id } = await setup();
        jest.mocked(globalThis.fetch).mockResolvedValueOnce(Response.json({ message: 'private-error' }, { status: 429 }));
        const rejected = await send(id).expect(201);
        expect(rejected.body.emailStatus).toBe('unconfirmed');
        expect(rejected.text).not.toContain('private-error');
        const timeout = await send(id).expect(201);
        expect(timeout.body.emailStatus).toBe('unconfirmed');
        expect(globalThis.fetch).toHaveBeenCalledTimes(2);
        await accept(timeout.body.token).expect(204);
      });
    });

    it('allows exactly one password setup and subsequent email login', async () => {
      const { id, token } = await setup();
      const list = await call('get', BASE, s.adminA);
      expect(list.text).toContain('pending');
      expect(list.text).not.toContain(token);
      expect(list.text).not.toContain('invitationHash');
      const attempts = await Promise.all([accept(token), accept(token)]);
      expect(attempts.map(r => r.status).sort()).toEqual([204, 403]);
      await issue(id).expect(409);
      const login = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
      expect(login.body.user.id).toBe(id);
      expect((await call('get', BASE, s.adminA)).text).toContain('accepted');
    });

    it('rejects non-admins, foreign companies and access tokens used as invitations', async () => {
      const { id, token } = await setup();
      await issue(id, s.managerA).expect(403);
      await issue(id, s.repA1).expect(403);
      await issue(id, s.adminB).expect(404);
      await accept(tokenFor(s.adminB)).expect(403);
      const foreign = jwt.sign({ type: 'invitation', sub: id, companyId: s.companyBId }, env.JWT_ACCESS_SECRET);
      await accept(foreign).expect(403);
      await accept(token, { companyId: s.companyBId }).expect(400);
      await request(app).get(BASE).set('Authorization', 'Bearer ' + token).expect(401);
    });

    it('invalidates replaced and expired links', async () => {
      const { id, token } = await setup();
      const next = await issue(id).expect(201);
      await accept(token).expect(403);
      await runWithTenant(s.companyAId, () => UserModel.updateOne({ _id: id },
        { $set: { invitationExpiresAt: new Date(0) } }).exec());
      await accept(next.body.token).expect(403);
      expect((await call('get', BASE, s.adminA)).text).toContain('expired');
    });

    it('checks email, password length and account changes', async () => {
      const { id, token } = await setup();
      await accept(token, { email: 'wrong@example.org' }).expect(403);
      await accept(token, { password: 'short' }).expect(400);
      await accept(token, { password: 'é'.repeat(37) }).expect(400);
      await call('patch', BASE + '/' + id, s.adminA).send({ role: 'manager' }).expect(200);
      await accept(token).expect(403);
      const next = await issue(id).expect(201);
      await call('post', BASE + '/' + id + '/deactivate', s.adminA).expect(200);
      await accept(next.body.token).expect(403);
      await issue(id).expect(409);
    });
  });

  describe('GET /users', () => {
    it('admin lists the whole company, never another company, never password hashes', async () => {
      const res = await call('get', BASE, s.adminA);
      expect(res.status).toBe(200);
      expect(names(res)).toEqual(['Admin A', 'Admin A2', 'Manager A', 'Rep A1', 'Rep A2', 'Rep A3']);
      expect(res.body.nextCursor).toBeNull();
      for (const item of res.body.items as Array<{ companyId: string }>) {
        expect(item.companyId).toBe(s.companyAId);
      }
      const raw = JSON.stringify(res.body);
      expect(raw).not.toContain('passwordHash');
      expect(raw).not.toContain(SECRET_HASH);
    });

    it('manager lists only self and direct reports', async () => {
      const res = await call('get', BASE, s.managerA);
      expect(res.status).toBe(200);
      expect(names(res)).toEqual(['Manager A', 'Rep A1', 'Rep A2']);
    });

    it('rejects rep with 403 and missing token with 401', async () => {
      const rep = await call('get', BASE, s.repA1);
      expect(rep.status).toBe(403);
      expect(rep.body.code).toBe('INSUFFICIENT_ROLE');
      expect((await call('get', BASE)).status).toBe(401);
    });

    it('cross-tenant: company B admin sees only company B users', async () => {
      const res = await call('get', BASE, s.adminB);
      expect(res.status).toBe(200);
      expect(names(res)).toEqual(['Admin B', 'Rep B']);
    });

    it('filters by role and isActive', async () => {
      expect(names(await call('get', `${BASE}?role=rep`, s.adminA))).toEqual([
        'Rep A1',
        'Rep A2',
        'Rep A3',
      ]);
      expect(names(await call('get', `${BASE}?isActive=false`, s.adminA))).toEqual(['Rep A2']);
      expect(names(await call('get', `${BASE}?isActive=true&role=manager`, s.adminA))).toEqual([
        'Manager A',
      ]);
    });

    it('rejects unknown query keys, limit above 100 and a bad cursor', async () => {
      const spoof = await call('get', `${BASE}?companyId=${s.companyBId}`, s.adminA);
      expect(spoof.status).toBe(400);
      expect(spoof.body.code).toBe('VALIDATION_ERROR');
      expect((await call('get', `${BASE}?limit=101`, s.adminA)).status).toBe(400);
      expect((await call('get', `${BASE}?cursor=not-an-id`, s.adminA)).status).toBe(400);
    });

    it('paginates with a cursor', async () => {
      const page1 = await call('get', `${BASE}?limit=4`, s.adminA);
      expect(page1.status).toBe(200);
      expect(page1.body.items).toHaveLength(4);
      expect(typeof page1.body.nextCursor).toBe('string');

      const page2 = await call('get', `${BASE}?limit=4&cursor=${page1.body.nextCursor}`, s.adminA);
      expect(page2.status).toBe(200);
      expect(page2.body.items).toHaveLength(2);
      expect(page2.body.nextCursor).toBeNull();

      const ids = [...page1.body.items, ...page2.body.items].map((item: { id: string }) => item.id);
      expect(new Set(ids).size).toBe(6);
    });
  });

  describe('POST /users', () => {
    it('creates a rep with a normalised phone and lowercased email', async () => {
      const res = await call('post', BASE, s.adminA).send({
        name: '  New Rep ',
        phone: '98765 43211',
        email: 'New.Rep@Acme.test',
        role: 'rep',
        managerId: idOf(s.managerA),
      });
      expect(res.status).toBe(201);
      expect(res.body.name).toBe('New Rep');
      expect(res.body.phone).toBe('+919876543211');
      expect(res.body.email).toBe('new.rep@acme.test');
      expect(res.body.role).toBe('rep');
      expect(res.body.isActive).toBe(true);
      expect(res.body.managerId).toBe(idOf(s.managerA));
      expect(res.body.companyId).toBe(s.companyAId);
      expect(res.body.passwordHash).toBeUndefined();

      const stored = await runWithTenant(s.companyAId, () =>
        UserModel.findOne({ phone: '+919876543211' }).exec(),
      );
      expect(stored?.companyId.toString()).toBe(s.companyAId);
    });

    it('rejects unknown fields and invalid values', async () => {
      const base = { name: 'X', phone: '+919876543212', role: 'rep' };
      const extras = [
        { companyId: s.companyBId },
        { isActive: false },
        { passwordHash: 'x' },
      ];
      for (const extra of extras) {
        const res = await call('post', BASE, s.adminA).send({ ...base, ...extra });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
      }
      expect((await call('post', BASE, s.adminA).send({ ...base, phone: '123' })).status).toBe(400);
      expect(
        (await call('post', BASE, s.adminA).send({ ...base, email: 'not-an-email' })).status,
      ).toBe(400);
      expect((await call('post', BASE, s.adminA).send({ ...base, role: 'owner' })).status).toBe(400);
      expect((await call('post', BASE, s.adminA).send({ name: 'X', phone: base.phone })).status).toBe(
        400,
      );
    });

    it('rejects manager and rep with 403', async () => {
      const body = { name: 'X', phone: '+919876543212', role: 'rep' };
      const manager = await call('post', BASE, s.managerA).send(body);
      expect(manager.status).toBe(403);
      expect(manager.body.code).toBe('INSUFFICIENT_ROLE');
      expect((await call('post', BASE, s.repA1).send(body)).status).toBe(403);
    });

    it('returns 409 PHONE_TAKEN in the same company but allows the same phone in another company', async () => {
      const dup = await call('post', BASE, s.adminA).send({
        name: 'Dup',
        phone: '+919800000304',
        role: 'rep',
      });
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('PHONE_TAKEN');

      const otherTenantPhone = await call('post', BASE, s.adminA).send({
        name: 'Same As Beta',
        phone: '+919800000402',
        role: 'rep',
      });
      expect(otherTenantPhone.status).toBe(201);
    });

    it('returns a generic 409 EMAIL_IN_USE, including for an email used in another company', async () => {
      const first = await call('post', BASE, s.adminA).send({
        name: 'E1',
        phone: '+919876543213',
        email: 'dup@acme.test',
        role: 'rep',
      });
      expect(first.status).toBe(201);

      const sameCompany = await call('post', BASE, s.adminA).send({
        name: 'E2',
        phone: '+919876543214',
        email: 'dup@acme.test',
        role: 'rep',
      });
      expect(sameCompany.status).toBe(409);
      expect(sameCompany.body.code).toBe('EMAIL_IN_USE');

      const otherCompany = await call('post', BASE, s.adminB).send({
        name: 'E3',
        phone: '+919876543214',
        email: 'dup@acme.test',
        role: 'rep',
      });
      expect(otherCompany.status).toBe(409);
      expect(otherCompany.body.code).toBe('EMAIL_IN_USE');
    });

    it('enforces managerId rules', async () => {
      const inactiveManager = await makeUser(
        s.companyAId,
        'Dead Manager',
        '+919800000307',
        'manager',
        { isActive: false },
      );
      const managerB = await makeUser(s.companyBId, 'Manager B', '+919800000403', 'manager');
      const phone = '+919876543216';
      const send = (extra: Record<string, unknown>) =>
        call('post', BASE, s.adminA).send({ name: 'M', phone, role: 'rep', ...extra });

      const badManagers = [
        idOf(s.repA3), // a rep
        idOf(inactiveManager), // inactive
        idOf(managerB), // other company
        new mongoose.Types.ObjectId().toString(), // does not exist
      ];
      for (const managerId of badManagers) {
        const res = await send({ managerId });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_MANAGER');
      }

      const managerWithManager = await send({ role: 'manager', managerId: idOf(s.managerA) });
      expect(managerWithManager.status).toBe(400);
      expect(managerWithManager.body.code).toBe('INVALID_MANAGER');

      const adminWithManager = await send({ role: 'admin', managerId: idOf(s.managerA) });
      expect(adminWithManager.status).toBe(400);
      expect(adminWithManager.body.code).toBe('INVALID_MANAGER');

      const noManager = await send({ phone: '+919876543217' });
      expect(noManager.status).toBe(201);
      expect(noManager.body.managerId).toBeUndefined();

      const withManager = await send({ phone: '+919876543215', managerId: idOf(s.managerA) });
      expect(withManager.status).toBe(201);
    });
  });

  describe('PATCH /users/:id', () => {
    it('updates name, phone and email', async () => {
      const res = await call('patch', `${BASE}/${idOf(s.repA3)}`, s.adminA).send({
        name: 'Renamed',
        phone: '98765 43220',
        email: 'Renamed@Acme.test',
      });
      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Renamed');
      expect(res.body.phone).toBe('+919876543220');
      expect(res.body.email).toBe('renamed@acme.test');
      expect(res.body.passwordHash).toBeUndefined();
    });

    it('cross-tenant: 404 in both directions and the user is unchanged', async () => {
      const fromB = await call('patch', `${BASE}/${idOf(s.repA1)}`, s.adminB).send({ name: 'Hacked' });
      expect(fromB.status).toBe(404);
      expect(fromB.body.code).toBe('USER_NOT_FOUND');

      const fromA = await call('patch', `${BASE}/${idOf(s.repB)}`, s.adminA).send({ name: 'Hacked' });
      expect(fromA.status).toBe(404);

      const stored = await runWithTenant(s.companyAId, () =>
        UserModel.findById(s.repA1._id).exec(),
      );
      expect(stored?.name).toBe('Rep A1');
    });

    it('returns 404 for a malformed id and 400 for empty or unknown-field bodies', async () => {
      const bad = await call('patch', `${BASE}/not-an-id`, s.adminA).send({ name: 'x' });
      expect(bad.status).toBe(404);
      expect(bad.body.code).toBe('USER_NOT_FOUND');

      const url = `${BASE}/${idOf(s.repA3)}`;
      expect((await call('patch', url, s.adminA).send({})).status).toBe(400);
      expect((await call('patch', url, s.adminA).send({ companyId: s.companyBId })).status).toBe(400);
      expect((await call('patch', url, s.adminA).send({ isActive: false })).status).toBe(400);
      expect((await call('patch', url, s.adminA).send({ passwordHash: 'x' })).status).toBe(400);
    });

    it('rejects manager and rep with 403', async () => {
      const url = `${BASE}/${idOf(s.repA3)}`;
      const manager = await call('patch', url, s.managerA).send({ name: 'x' });
      expect(manager.status).toBe(403);
      expect(manager.body.code).toBe('INSUFFICIENT_ROLE');
      expect((await call('patch', url, s.repA1).send({ name: 'x' })).status).toBe(403);
    });

    it('assigns and clears a rep manager', async () => {
      const url = `${BASE}/${idOf(s.repA3)}`;
      const assigned = await call('patch', url, s.adminA).send({ managerId: idOf(s.managerA) });
      expect(assigned.status).toBe(200);
      expect(assigned.body.managerId).toBe(idOf(s.managerA));

      const cleared = await call('patch', url, s.adminA).send({ managerId: null });
      expect(cleared.status).toBe(200);
      expect(cleared.body.managerId).toBeUndefined();
    });

    it('clears the manager when a rep is promoted to manager', async () => {
      const res = await call('patch', `${BASE}/${idOf(s.repA1)}`, s.adminA).send({ role: 'manager' });
      expect(res.status).toBe(200);
      expect(res.body.role).toBe('manager');
      expect(res.body.managerId).toBeUndefined();
    });

    it('blocks changing the role of a manager who still has reports', async () => {
      const res = await call('patch', `${BASE}/${idOf(s.managerA)}`, s.adminA).send({ role: 'rep' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('MANAGER_HAS_REPORTS');

      const stored = await runWithTenant(s.companyAId, () =>
        UserModel.findById(s.managerA._id).exec(),
      );
      expect(stored?.role).toBe('manager');
    });

    it('never demotes the last active admin, but allows it while another admin exists', async () => {
      const demoteSecond = await call('patch', `${BASE}/${idOf(s.adminA2)}`, s.adminA).send({
        role: 'manager',
      });
      expect(demoteSecond.status).toBe(200);

      const demoteLast = await call('patch', `${BASE}/${idOf(s.adminA)}`, s.adminA).send({
        role: 'manager',
      });
      expect(demoteLast.status).toBe(409);
      expect(demoteLast.body.code).toBe('LAST_ADMIN');
    });

    it('returns 409 for duplicate phone and duplicate email', async () => {
      const phoneDup = await call('patch', `${BASE}/${idOf(s.repA3)}`, s.adminA).send({
        phone: '+919800000304',
      });
      expect(phoneDup.status).toBe(409);
      expect(phoneDup.body.code).toBe('PHONE_TAKEN');

      const setEmail = await call('patch', `${BASE}/${idOf(s.repA1)}`, s.adminA).send({
        email: 'taken@acme.test',
      });
      expect(setEmail.status).toBe(200);
      const emailDup = await call('patch', `${BASE}/${idOf(s.repA3)}`, s.adminA).send({
        email: 'taken@acme.test',
      });
      expect(emailDup.status).toBe(409);
      expect(emailDup.body.code).toBe('EMAIL_IN_USE');
    });

    it('rejects an invalid manager assignment', async () => {
      const toRep = await call('patch', `${BASE}/${idOf(s.repA3)}`, s.adminA).send({
        managerId: idOf(s.repA1),
      });
      expect(toRep.status).toBe(400);
      expect(toRep.body.code).toBe('INVALID_MANAGER');

      const onAdmin = await call('patch', `${BASE}/${idOf(s.adminA2)}`, s.adminA).send({
        managerId: idOf(s.managerA),
      });
      expect(onAdmin.status).toBe(400);
      expect(onAdmin.body.code).toBe('INVALID_MANAGER');

      const promoteWithManager = await call('patch', `${BASE}/${idOf(s.repA3)}`, s.adminA).send({
        role: 'manager',
        managerId: idOf(s.managerA),
      });
      expect(promoteWithManager.status).toBe(400);
      expect(promoteWithManager.body.code).toBe('INVALID_MANAGER');
    });
  });

  describe('POST /users/:id/deactivate', () => {
    it('deactivates, revokes refresh tokens and kills the unexpired JWT', async () => {
      const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await runWithTenant(s.companyAId, async () => {
        await RefreshTokenModel.create({ userId: s.repA1._id, tokenHash: 'rt-a1-1', expiresAt: future });
        await RefreshTokenModel.create({ userId: s.repA1._id, tokenHash: 'rt-a1-2', expiresAt: future });
        await RefreshTokenModel.create({ userId: s.repA3._id, tokenHash: 'rt-a3-1', expiresAt: future });
      });

      const res = await call('post', `${BASE}/${idOf(s.repA1)}/deactivate`, s.adminA);
      expect(res.status).toBe(200);
      expect(res.body.isActive).toBe(false);

      const revoked = await runWithTenant(s.companyAId, () =>
        RefreshTokenModel.find({ userId: s.repA1._id }).lean().exec(),
      );
      expect(revoked).toHaveLength(2);
      expect(revoked.every((token) => Boolean(token.revokedAt))).toBe(true);

      const untouched = await runWithTenant(s.companyAId, () =>
        RefreshTokenModel.find({ userId: s.repA3._id }).lean().exec(),
      );
      expect(untouched).toHaveLength(1);
      expect(untouched[0]?.revokedAt ?? null).toBeNull();

      const oldJwt = await call('get', BASE, s.repA1);
      expect(oldJwt.status).toBe(403);
      expect(oldJwt.body.code).toBe('ACCOUNT_DEACTIVATED');
    });

    it('is idempotent', async () => {
      const url = `${BASE}/${idOf(s.repA1)}/deactivate`;
      expect((await call('post', url, s.adminA)).status).toBe(200);
      const again = await call('post', url, s.adminA);
      expect(again.status).toBe(200);
      expect(again.body.isActive).toBe(false);
    });

    it('never deactivates the last active admin', async () => {
      const other = await call('post', `${BASE}/${idOf(s.adminA2)}/deactivate`, s.adminA);
      expect(other.status).toBe(200);

      const self = await call('post', `${BASE}/${idOf(s.adminA)}/deactivate`, s.adminA);
      expect(self.status).toBe(409);
      expect(self.body.code).toBe('LAST_ADMIN');

      expect((await call('get', BASE, s.adminA)).status).toBe(200);
    });

    it('cross-tenant: company B admin gets 404 and the user stays active', async () => {
      const res = await call('post', `${BASE}/${idOf(s.repA1)}/deactivate`, s.adminB);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('USER_NOT_FOUND');

      const stored = await runWithTenant(s.companyAId, () =>
        UserModel.findById(s.repA1._id).exec(),
      );
      expect(stored?.isActive).toBe(true);
    });

    it('rejects manager, rep and missing token; malformed id is 404', async () => {
      const url = `${BASE}/${idOf(s.repA3)}/deactivate`;
      const manager = await call('post', url, s.managerA);
      expect(manager.status).toBe(403);
      expect(manager.body.code).toBe('INSUFFICIENT_ROLE');
      expect((await call('post', url, s.repA1)).status).toBe(403);
      expect((await call('post', url)).status).toBe(401);
      expect((await call('post', `${BASE}/not-an-id/deactivate`, s.adminA)).status).toBe(404);
    });

    it('rolls back the deactivation when token revocation fails', async () => {
      const spy = jest
        .spyOn(RefreshTokenModel, 'updateMany')
        .mockImplementationOnce((() => {
          throw new Error('forced failure');
        }) as never);

      const res = await call('post', `${BASE}/${idOf(s.repA1)}/deactivate`, s.adminA);
      spy.mockRestore();
      expect(res.status).toBe(500);
      expect(res.body.code).toBe('INTERNAL_SERVER_ERROR');

      const stored = await runWithTenant(s.companyAId, () =>
        UserModel.findById(s.repA1._id).exec(),
      );
      expect(stored?.isActive).toBe(true);
    });

    it('two admins deactivating each other at once leave exactly one active admin', async () => {
      const results = await Promise.all([
        call('post', `${BASE}/${idOf(s.adminA2)}/deactivate`, s.adminA),
        call('post', `${BASE}/${idOf(s.adminA)}/deactivate`, s.adminA2),
      ]);
      const statuses = results.map((result) => result.status).sort((a, b) => a - b);
      expect(statuses[0]).toBe(200);
      expect([403, 409]).toContain(statuses[1]);

      const activeAdmins = await runWithTenant(s.companyAId, () =>
        UserModel.countDocuments({ role: 'admin', isActive: true }).exec(),
      );
      expect(activeAdmins).toBe(1);
    });
  });
});