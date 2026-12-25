import { describe, it, expect, beforeAll, beforeEach, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { AssignmentCursorModel } from '../src/models/assignment-cursor.model';
import { AuditLogModel } from '../src/models/audit-log.model';
import { CallModel } from '../src/models/call.model';
import { TaskModel } from '../src/models/task.model';
import { CompanyModel } from '../src/models/company.model';
import { LeadModel } from '../src/models/lead.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { UserModel } from '../src/models/user.model';

const BASE = '/api/v1/leads';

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

async function makeStatus(companyId: string, name: string, position: number) {
  return runWithTenant(companyId, () => LeadStatusModel.create({ name, position }));
}
type TestStatus = Awaited<ReturnType<typeof makeStatus>>;

interface LeadExtras {
  source?: string;
  tags?: string[];
  altPhone?: string;
  email?: string;
}

async function makeLead(
  companyId: string,
  owner: TestUser,
  status: TestStatus,
  name: string,
  phone: string,
  extras: LeadExtras = {},
) {
  return runWithTenant(companyId, () =>
    LeadModel.create({
      ownerId: owner._id,
      statusId: status._id,
      name,
      phone,
      createdBy: owner._id,
      ...extras,
    }),
  );
}
type TestLead = Awaited<ReturnType<typeof makeLead>>;

interface Seed {
  companyAId: string;
  companyBId: string;
  adminA: TestUser;
  managerA: TestUser;
  repA1: TestUser; // report of managerA
  repA2: TestUser; // report of managerA, inactive
  repA3: TestUser; // not a report of managerA
  repA4: TestUser; // report of managerA, active, owns no lead
  adminB: TestUser;
  repB: TestUser;
  statusA1: TestStatus; // position 0 (default)
  statusA2: TestStatus; // position 1
  statusB: TestStatus;
  leadAdmin: TestLead;
  leadMgr: TestLead;
  leadRep1: TestLead;
  leadRep2: TestLead;
  leadRep3: TestLead;
  leadB: TestLead;
}

describe('Step 3: Leads API', () => {
  let app: ReturnType<typeof createApp>;
  let s: Seed;

  describe('Round-robin assignment', () => {
    const auto = { assignment: 'round-robin' };
    const row = (index: number) => ({ name: 'Auto ' + index, phone: '+91987652' + String(1000 + index) });
    const create = (index: number, actor = s.adminA) => call('post', BASE, actor).send({ ...row(index), ...auto });

    it('uses independent company and team rotations and skips inactive reps', async () => {
      const otherAdmin = await makeUser(s.companyAId, 'Other Admin', '+919876523234', 'admin');
      for (const [index, [actor, expected]] of [
        [s.adminA, s.repA1], [s.managerA, s.repA1], [s.adminB, s.repB],
        [otherAdmin, s.repA3], [s.managerA, s.repA4], [s.adminA, s.repA4],
        [s.managerA, s.repA1], [s.adminA, s.repA1],
      ].entries()) {
        const response = await create(index, actor).expect(201);
        expect(response.body.ownerId).toBe(idOf(expected!));
      }
    });

    it('shares turns with CSV batches and skips duplicates, invalid rows and manual leads', async () => {
      await create(0).expect(201);
      await call('post', BASE, s.adminA).send({ ...row(1), ownerId: idOf(s.repA4) }).expect(201);
      await call('post', BASE + '/import', s.adminA).send({
        ...auto, rows: [row(0), { name: 'Missing phone' }, row(2)],
      }).expect(200, { results: [
        { status: 'duplicate' }, { status: 'invalid', message: 'Invalid fields: phone' }, { status: 'created' },
      ] });
      await call('post', BASE + '/import', s.adminA).send({ ...auto, rows: [row(3)] }).expect(200);
      const leads = await leadsIn(s.companyAId);
      expect(String(leads.find(l => l.name === 'Auto 2')?.ownerId)).toBe(idOf(s.repA3));
      expect(String(leads.find(l => l.name === 'Auto 3')?.ownerId)).toBe(idOf(s.repA4));
      expect((await create(4).expect(201)).body.ownerId).toBe(idOf(s.repA1));
    });

    it('rejects rep access, conflicting options and client-selected teams', async () => {
      await create(0, s.repA1).expect(403);
      await call('post', BASE + '/import', s.repA1).send({ ...auto, rows: [row(0)] }).expect(403);
      for (const extra of [{ ownerId: idOf(s.repA1) }, { managerId: idOf(s.managerA) }, { companyId: s.companyBId }]) {
        await call('post', BASE, s.adminA).send({ ...row(0), ...auto, ...extra }).expect(400);
        await call('post', BASE + '/import', s.adminA).send({ rows: [row(0)], ...auto, ...extra }).expect(400);
      }
    });

    it('handles changes in eligibility without falling back to an owner outside the team', async () => {
      await create(0, s.managerA).expect(201);
      await runWithTenant(s.companyAId, () => UserModel.updateOne({ _id: s.repA4._id }, { isActive: false }).exec());
      expect((await create(1, s.managerA).expect(201)).body.ownerId).toBe(idOf(s.repA1));
      await runWithTenant(s.companyAId, () => UserModel.updateOne({ _id: s.repA1._id }, { $unset: { managerId: 1 } }).exec());
      expect((await create(2, s.managerA).expect(409)).body.code).toBe('NO_ACTIVE_REPS');
      await call('post', BASE + '/import', s.managerA).send({ ...auto, rows: [row(3)] }).expect(409);
      expect((await leadsIn(s.companyAId)).some(l => l.phone === row(2).phone)).toBe(false);
    });

    it('rolls back a turn on audit failure and balances concurrent submissions', async () => {
      const audit = failNextAuditWrite();
      try { await create(0).expect(500); } finally { audit.mockRestore(); }
      expect((await create(1).expect(201)).body.ownerId).toBe(idOf(s.repA1));
      const responses = await Promise.all([2, 3, 4, 5, 6, 7].map(i => create(i, s.managerA).expect(201)));
      for (const rep of [s.repA1, s.repA4]) {
        expect(responses.filter(r => r.body.ownerId === idOf(rep))).toHaveLength(3);
      }
    });

    it('pages assignments and hides earlier owners outside the viewer’s scope', async () => {
      await create(0).expect(201);
      const lead = (await create(1).expect(201)).body;
      const path = BASE + '/' + lead.id;
      await call('post', path + '/assign', s.adminA).send({ ownerId: idOf(s.repA1) }).expect(200);
      const timeline = path + '/timeline';
      const first = await call('get', timeline, s.adminA).query({ limit: 1 }).expect(200);
      expect(first.body.items).toMatchObject([{
        kind: 'assignment', method: 'manual', owner: s.repA1.name, previousOwner: s.repA3.name,
      }]);
      const second = await call('get', timeline, s.adminA).query({ cursor: first.body.nextCursor }).expect(200);
      expect(second.body.items).toMatchObject([{ kind: 'assignment', method: 'round-robin', owner: s.repA3.name }]);
      for (const actor of [s.managerA, s.repA1]) {
        const scoped = await call('get', timeline, actor).expect(200);
        expect(scoped.body.items[0].previousOwner).toBe('Another member');
        expect(scoped.text).not.toContain(s.repA3.name);
        expect(scoped.text).not.toContain(idOf(s.repA3));
      }
      await call('get', timeline, s.adminB).expect(404);
    });
  });

  describe('CSV import', () => {
    const url = BASE + '/import';
    const row = { name: 'Sample', phone: '9876510789' };

    it('normalizes numbers, skips duplicates, reports invalid rows and audits successful creates', async () => {
      const rows = [row, { ...row, phone: '+919876510789' }, { ...row, phone: 'bad' },
        { ...row, phone: s.leadRep1.phone }];
      const response = await call('post', url, s.repA1).send({ rows }).expect(200);
      expect(response.body.results).toEqual([
        { status: 'created' }, { status: 'duplicate' },
        { status: 'invalid', message: 'Invalid fields: phone' }, { status: 'duplicate' },
      ]);
      await runWithTenant(s.companyAId, async () => {
        const lead = await LeadModel.findOne({ phone: '+919876510789' }).orFail();
        expect(String(lead.ownerId)).toBe(String(s.repA1._id));
        expect(String(lead.statusId)).toBe(String(s.statusA1._id));
        expect(await AuditLogModel.countDocuments({ action: 'lead.create', entityId: lead._id })).toBe(1);
      });
    });

    it('can replay a file across batches without creating extra leads or audit entries', async () => {
      const rows = Array.from({ length: 12 }, (_, index) => ({
        name: 'Import ' + index, phone: String(9876510800 + index),
      }));
      for (const status of ['created', 'duplicate']) {
        for (const batch of [rows.slice(0, 10), rows.slice(10)]) {
          await call('post', url, s.repA1).send({ rows: batch })
            .expect(200, { results: batch.map(() => ({ status })) });
        }
      }
      await runWithTenant(s.companyAId, async () => {
        const leads = await LeadModel.find({ name: /^Import / }).select('_id').lean();
        expect(leads).toHaveLength(12);
        expect(await AuditLogModel.countDocuments({
          action: 'lead.create', entityId: { $in: leads.map(lead => lead._id) },
        })).toBe(12);
      });
    });

    it('rejects foreign owners and statuses, and isolates duplicate checks by company', async () => {
      const rows = [row];
      await call('post', url, s.adminA).send({ rows, ownerId: s.repB._id }).expect(404);
      await call('post', url, s.adminA).send({ rows, statusId: s.statusB._id }).expect(404);
      for (const user of [s.adminA, s.adminB]) {
        await call('post', url, user).send({ rows }).expect(200, { results: [{ status: 'created' }] });
      }
    });

    it('honors rep and manager ownership limits', async () => {
      const rows = [row];
      await call('post', url, s.repA1).send({ rows, ownerId: s.repA4._id }).expect(403);
      await call('post', url, s.managerA).send({ rows, ownerId: s.repA3._id }).expect(403);
      await call('post', url, s.managerA).send({ rows, ownerId: s.repA1._id, statusId: s.statusA2._id })
        .expect(200, { results: [{ status: 'created' }] });
    });

    it('requires authentication and rejects empty, oversized or unrecognized input', async () => {
      await call('post', url).send({ rows: [row] }).expect(401);
      for (const rows of [[], Array(11).fill(row), [{ ...row, companyId: s.companyBId }]]) {
        await call('post', url, s.adminA).send({ rows }).expect(400);
      }
      await call('post', url, s.adminA).send({ rows: [row], companyId: s.companyBId }).expect(400);
    });
  });

  it('protects timeline access and rejects invalid pagination or tenant overrides', async () => {
    const path = BASE + '/' + s.leadRep1._id + '/timeline';
    await call('get', path).expect(401);
    await call('get', path, s.adminB).expect(404);
    await call('get', path, s.repA3).expect(404);
    await call('get', path, s.repA1).query({ cursor: 'bad' }).expect(400);
    await call('get', path, s.adminA).query({ companyId: s.companyBId }).expect(400);
    await call('get', path, s.managerA).expect(200, { items: [], nextCursor: null });
  });

  it('pages activity newest first, including only genuine status changes', async () => {
    const leadId = s.leadRep1._id;
    const path = BASE + '/' + leadId;
    await runWithTenant(s.companyAId, async () => {
      await CallModel.create({
        repId: s.repA1._id, leadId, direction: 'outgoing', startedAt: new Date(0),
        phone: s.leadRep1.phone, durationSeconds: 45, deviceCallId: 'test-1',
      });
      await TaskModel.create({ leadId, title: 'Check in', assignedTo: s.repA1._id, dueAt: new Date() });
    });
    await call('post', path + '/notes', s.repA1).send({ body: 'Interested' }).expect(201);
    const statusId = String(s.statusA1._id);
    await call('patch', path, s.repA1).send({ statusId }).expect(200);
    await call('patch', path, s.repA1).send({ statusId, name: 'Edited lead' }).expect(200);
    const first = await call('get', path + '/timeline', s.repA1).query({ limit: 2 }).expect(200);
    expect(first.body.items).toMatchObject([
      { kind: 'status', from: String(s.statusA2._id), to: statusId },
      { kind: 'note', body: 'Interested' },
    ]);
    const second = await call('get', path + '/timeline', s.repA1)
      .query({ limit: 2, cursor: first.body.nextCursor }).expect(200);
    expect(second.body.items).toMatchObject([
      { kind: 'task', title: 'Check in', status: 'pending' },
      { kind: 'call', durationSeconds: 45 },
    ]);
    expect(second.body.nextCursor).toBeNull();
  });

  it('keeps calls and tasks owned outside the team private on a visible lead', async () => {
    const leadId = s.leadRep1._id;
    await runWithTenant(s.companyAId, async () => {
      await CallModel.create({
        leadId, repId: s.repA3._id, direction: 'incoming', durationSeconds: 10,
        startedAt: new Date(), deviceCallId: 'private', phone: s.leadRep1.phone,
      });
      await TaskModel.create({ leadId, title: 'Private', assignedTo: s.repA3._id, dueAt: new Date() });
    });
    const path = BASE + '/' + leadId + '/timeline';
    await call('get', path, s.managerA).expect(200, { items: [], nextCursor: null });
    await call('get', path, s.repA1).expect(200, { items: [], nextCursor: null });
    const all = await call('get', path, s.adminA).expect(200);
    expect(all.body.items).toHaveLength(2);
  });

  function call(method: 'get' | 'post' | 'patch' | 'delete', url: string, user?: TestUser) {
    const req = request(app)[method](url);
    return user ? req.set('Authorization', `Bearer ${tokenFor(user)}`) : req;
  }

  function names(res: { body: { items: Array<{ name: string }> } }): string[] {
    return res.body.items.map((item) => item.name).sort();
  }

  const idOf = (doc: { _id: mongoose.Types.ObjectId }): string => doc._id.toString();

  const leadsIn = (companyId: string) =>
    runWithTenant(companyId, () => LeadModel.find({}).lean().exec());
  const leadById = (companyId: string, lead: TestLead) =>
    runWithTenant(companyId, () => LeadModel.findById(lead._id).lean().exec());
  const logsFor = (companyId: string) =>
    runWithTenant(companyId, () => AuditLogModel.find({}).sort({ createdAt: 1 }).lean().exec());

  function failNextAuditWrite() {
    return jest.spyOn(AuditLogModel, 'create').mockImplementationOnce((() => {
      throw new Error('forced failure');
    }) as never);
  }

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      LeadStatusModel.syncIndexes(),
      LeadModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
      AssignmentCursorModel.syncIndexes(),
    ]);
    app = createApp();
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Leads Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Leads Beta', plan: 'starter' });
    const companyAId = companyA._id.toString();
    const companyBId = companyB._id.toString();

    const adminA = await makeUser(companyAId, 'Admin A', '+919800000501', 'admin');
    const managerA = await makeUser(companyAId, 'Manager A', '+919800000502', 'manager');
    const repA1 = await makeUser(companyAId, 'Rep A1', '+919800000503', 'rep', {
      managerId: managerA._id,
    });
    const repA2 = await makeUser(companyAId, 'Rep A2', '+919800000504', 'rep', {
      managerId: managerA._id,
      isActive: false,
    });
    const repA3 = await makeUser(companyAId, 'Rep A3', '+919800000505', 'rep');
    const repA4 = await makeUser(companyAId, 'Rep A4', '+919800000506', 'rep', {
      managerId: managerA._id,
    });
    const adminB = await makeUser(companyBId, 'Admin B', '+919800000601', 'admin');
    const repB = await makeUser(companyBId, 'Rep B', '+919800000602', 'rep');

    // Created out of order on purpose: the default status must be chosen by position.
    const statusA2 = await makeStatus(companyAId, 'Contacted', 1);
    const statusA1 = await makeStatus(companyAId, 'New', 0);
    const statusB = await makeStatus(companyBId, 'New', 0);

    const leadAdmin = await makeLead(companyAId, adminA, statusA1, 'Lead Admin', '+919876510101');
    const leadMgr = await makeLead(companyAId, managerA, statusA1, 'Lead Manager', '+919876510102', {
      source: 'ads',
      tags: ['hot', 'vip'],
    });
    const leadRep1 = await makeLead(companyAId, repA1, statusA2, 'Lead Rep1', '+919876510103', {
      source: 'web',
      tags: ['hot'],
      altPhone: '+919876500201',
      email: 'rep1lead@example.com',
    });
    const leadRep2 = await makeLead(companyAId, repA2, statusA1, 'Lead Rep2', '+919876510104');
    const leadRep3 = await makeLead(companyAId, repA3, statusA1, 'Lead Rep3', '+919876510105');
    const leadB = await makeLead(companyBId, repB, statusB, 'Lead B', '+919876510201');

    s = {
      companyAId,
      companyBId,
      adminA,
      managerA,
      repA1,
      repA2,
      repA3,
      repA4,
      adminB,
      repB,
      statusA1,
      statusA2,
      statusB,
      leadAdmin,
      leadMgr,
      leadRep1,
      leadRep2,
      leadRep3,
      leadB,
    };
  });

  describe('GET /leads', () => {
    it('requires a token', async () => {
      const res = await call('get', BASE);
      expect(res.status).toBe(401);
    });

    it('admin lists the whole company and never another company', async () => {
      const res = await call('get', BASE, s.adminA);
      expect(res.status).toBe(200);
      expect(names(res)).toEqual([
        'Lead Admin',
        'Lead Manager',
        'Lead Rep1',
        'Lead Rep2',
        'Lead Rep3',
      ]);
      expect(res.body.nextCursor).toBeNull();
      for (const item of res.body.items as Array<{ companyId: string }>) {
        expect(item.companyId).toBe(s.companyAId);
      }
    });

    it('manager lists own and direct reports (inactive reports included), nothing else', async () => {
      const res = await call('get', BASE, s.managerA);
      expect(res.status).toBe(200);
      expect(names(res)).toEqual(['Lead Manager', 'Lead Rep1', 'Lead Rep2']);
    });

    it('rep lists only own leads', async () => {
      const res = await call('get', BASE, s.repA1);
      expect(res.status).toBe(200);
      expect(names(res)).toEqual(['Lead Rep1']);
    });

    it('company B admin sees only company B leads', async () => {
      const res = await call('get', BASE, s.adminB);
      expect(res.status).toBe(200);
      expect(names(res)).toEqual(['Lead B']);
    });

    it('searches partial names within role and tenant scope', async () => {
      for (const [user, expected] of [
        [s.repA1, ['Lead Rep1']],
        [s.managerA, ['Lead Rep1', 'Lead Rep2']],
        [s.adminA, ['Lead Rep1', 'Lead Rep2', 'Lead Rep3']],
      ] as const) {
        const res = await call('get', BASE, user).query({ name: '  D rE  ' }).expect(200);
        expect(names(res)).toEqual(expected);
      }
      const other = await call('get', BASE, s.adminB).query({ name: 'Lead' }).expect(200);
      expect(names(other)).toEqual(['Lead B']);
    });

    it('treats special characters as text and rejects invalid search strings', async () => {
      await makeLead(s.companyAId, s.repA1, s.statusA1, 'A+B [Sales].*', '+919876510195');
      for (const name of ['a+b [', '.*']) {
        const res = await call('get', BASE, s.repA1).query({ name }).expect(200);
        expect(names(res)).toEqual(['A+B [Sales].*']);
      }
      for (const name of ['   ', 'x'.repeat(121), '\0']) {
        await call('get', BASE, s.repA1).query({ name }).expect(400);
      }
    });

    it('combines name and status across cursor pages', async () => {
      const query = { name: 'rep', statusId: idOf(s.statusA1), limit: 1 };
      const first = await call('get', BASE, s.adminA).query(query).expect(200);
      expect(names(first)).toEqual(['Lead Rep2']);
      const last = await call('get', BASE, s.adminA)
        .query({ ...query, cursor: first.body.nextCursor }).expect(200);
      expect(names(last)).toEqual(['Lead Rep3']);
      expect(last.body.nextCursor).toBeNull();
    });

    it('filters by statusId, source, tag and exact phone', async () => {
      const byStatus = await call('get', `${BASE}?statusId=${idOf(s.statusA2)}`, s.adminA);
      expect(names(byStatus)).toEqual(['Lead Rep1']);

      const bySource = await call('get', `${BASE}?source=ads`, s.adminA);
      expect(names(bySource)).toEqual(['Lead Manager']);

      const byTag = await call('get', `${BASE}?tag=hot`, s.adminA);
      expect(names(byTag)).toEqual(['Lead Manager', 'Lead Rep1']);

      const byPhone = await call(
        'get',
        `${BASE}?phone=${encodeURIComponent('+919876510105')}`,
        s.adminA,
      );
      expect(names(byPhone)).toEqual(['Lead Rep3']);
    });

    it('filters by ownerId, and the role scope still applies on top', async () => {
      const admin = await call('get', `${BASE}?ownerId=${idOf(s.repA1)}`, s.adminA);
      expect(names(admin)).toEqual(['Lead Rep1']);

      const rep = await call('get', `${BASE}?ownerId=${idOf(s.repA3)}`, s.repA1);
      expect(rep.status).toBe(200);
      expect(rep.body.items).toEqual([]);

      const manager = await call('get', `${BASE}?ownerId=${idOf(s.repA3)}`, s.managerA);
      expect(manager.body.items).toEqual([]);
    });

    it('paginates with a cursor without gaps or duplicates', async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const url: string = cursor ? `${BASE}?limit=2&cursor=${cursor}` : `${BASE}?limit=2`;
        const res = await call('get', url, s.adminA);
        expect(res.status).toBe(200);
        expect(res.body.items.length).toBeLessThanOrEqual(2);
        seen.push(...(res.body.items as Array<{ id: string }>).map((item) => item.id));
        cursor = res.body.nextCursor as string | null;
        pages += 1;
      } while (cursor && pages < 10);

      expect(pages).toBe(3);
      expect(new Set(seen).size).toBe(5);
    });

    it('rejects unknown, spoofed and malformed query parameters', async () => {
      for (const query of ['companyId=abc', 'limit=101', 'cursor=bad', 'phone=abc', 'tag=a&tag=b']) {
        const res = await call('get', `${BASE}?${query}`, s.adminA);
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
      }
    });
  });

  describe('GET /leads/:id', () => {
    it('rep reads an own lead', async () => {
      const res = await call('get', `${BASE}/${idOf(s.leadRep1)}`, s.repA1);
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(idOf(s.leadRep1));
      expect(res.body.name).toBe('Lead Rep1');
      expect(res.body.tags).toEqual(['hot']);
      expect(res.body.altPhone).toBe('+919876500201');
    });

    it('rep gets 404 for another rep\'s lead in the same company', async () => {
      const res = await call('get', `${BASE}/${idOf(s.leadRep3)}`, s.repA1);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('LEAD_NOT_FOUND');
    });

    it('manager reads a report\'s lead but gets 404 outside the team', async () => {
      const inTeam = await call('get', `${BASE}/${idOf(s.leadRep1)}`, s.managerA);
      expect(inTeam.status).toBe(200);
      const outside = await call('get', `${BASE}/${idOf(s.leadRep3)}`, s.managerA);
      expect(outside.status).toBe(404);
    });

    it('cross-tenant: 404 in both directions', async () => {
      const a = await call('get', `${BASE}/${idOf(s.leadB)}`, s.adminA);
      expect(a.status).toBe(404);
      const b = await call('get', `${BASE}/${idOf(s.leadRep1)}`, s.adminB);
      expect(b.status).toBe(404);
    });

    it('malformed id is 404', async () => {
      const res = await call('get', `${BASE}/not-an-id`, s.adminA);
      expect(res.status).toBe(404);
    });
  });

  describe('POST /leads', () => {
    it('rep creates a lead: owner is the caller, default status is first by position, audited', async () => {
      const res = await call('post', BASE, s.repA1).send({
        name: 'New Lead',
        phone: '+919876500101',
      });
      expect(res.status).toBe(201);
      expect(res.body.ownerId).toBe(idOf(s.repA1));
      expect(res.body.createdBy).toBe(idOf(s.repA1));
      expect(res.body.statusId).toBe(idOf(s.statusA1));
      expect(res.body.companyId).toBe(s.companyAId);
      expect(res.body.phone).toBe('+919876500101');
      expect(res.body.tags).toEqual([]);

      const logs = await logsFor(s.companyAId);
      expect(logs).toHaveLength(1);
      expect(logs[0]?.action).toBe('lead.create');
      expect(logs[0]?.entity).toBe('Lead');
      expect(String(logs[0]?.entityId)).toBe(res.body.id);
      expect(String(logs[0]?.actorId)).toBe(idOf(s.repA1));
    });

    it('admin can create a lead for any active user of the company', async () => {
      const res = await call('post', BASE, s.adminA).send({
        name: 'For Rep3',
        phone: '+919876500102',
        ownerId: idOf(s.repA3),
      });
      expect(res.status).toBe(201);
      expect(res.body.ownerId).toBe(idOf(s.repA3));
      expect(res.body.createdBy).toBe(idOf(s.adminA));
    });

    it('rep cannot create a lead owned by someone else', async () => {
      const res = await call('post', BASE, s.repA1).send({
        name: 'Stolen',
        phone: '+919876500103',
        ownerId: idOf(s.repA3),
      });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('OWNER_NOT_ALLOWED');
      expect(await leadsIn(s.companyAId)).toHaveLength(5);
    });

    it('manager can own for self and reports, not outside the team', async () => {
      const toReport = await call('post', BASE, s.managerA).send({
        name: 'To Report',
        phone: '+919876500104',
        ownerId: idOf(s.repA1),
      });
      expect(toReport.status).toBe(201);

      const toOutsider = await call('post', BASE, s.managerA).send({
        name: 'To Outsider',
        phone: '+919876500105',
        ownerId: idOf(s.repA3),
      });
      expect(toOutsider.status).toBe(403);
      expect(toOutsider.body.code).toBe('OWNER_NOT_ALLOWED');

      const toAdmin = await call('post', BASE, s.managerA).send({
        name: 'To Admin',
        phone: '+919876500106',
        ownerId: idOf(s.adminA),
      });
      expect(toAdmin.status).toBe(403);
    });

    it('rejects an inactive owner or an owner from another company', async () => {
      const inactive = await call('post', BASE, s.adminA).send({
        name: 'Inactive Owner',
        phone: '+919876500107',
        ownerId: idOf(s.repA2),
      });
      expect(inactive.status).toBe(400);
      expect(inactive.body.code).toBe('INVALID_OWNER');

      const foreign = await call('post', BASE, s.adminA).send({
        name: 'Foreign Owner',
        phone: '+919876500108',
        ownerId: idOf(s.adminB),
      });
      expect(foreign.status).toBe(400);
      expect(foreign.body.code).toBe('INVALID_OWNER');
    });

    it('duplicate phone in the same company is 409; the same phone in another company is fine', async () => {
      const dup = await call('post', BASE, s.adminA).send({
        name: 'Dup',
        phone: '+919876510101',
      });
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('PHONE_TAKEN');
      expect(await leadsIn(s.companyAId)).toHaveLength(5);

      const otherCompany = await call('post', BASE, s.adminB).send({
        name: 'Same Phone, Other Company',
        phone: '+919876510101',
      });
      expect(otherCompany.status).toBe(201);
      expect(otherCompany.body.companyId).toBe(s.companyBId);
    });

    it('a status from another company is rejected; an own status is used', async () => {
      const foreign = await call('post', BASE, s.adminA).send({
        name: 'Foreign Status',
        phone: '+919876500109',
        statusId: idOf(s.statusB),
      });
      expect(foreign.status).toBe(400);
      expect(foreign.body.code).toBe('INVALID_STATUS');

      const own = await call('post', BASE, s.adminA).send({
        name: 'Own Status',
        phone: '+919876500110',
        statusId: idOf(s.statusA2),
      });
      expect(own.status).toBe(201);
      expect(own.body.statusId).toBe(idOf(s.statusA2));
    });

    it('normalises phone and email and removes duplicate tags', async () => {
      const res = await call('post', BASE, s.repA1).send({
        name: '  Normal  ',
        phone: '9876500777',
        email: ' USER@Example.COM ',
        source: ' referral ',
        tags: ['a', 'a', ' b '],
      });
      expect(res.status).toBe(201);
      expect(res.body.name).toBe('Normal');
      expect(res.body.phone).toBe('+919876500777');
      expect(res.body.email).toBe('user@example.com');
      expect(res.body.source).toBe('referral');
      expect(res.body.tags).toEqual(['a', 'b']);
    });

    it('rejects spoofed, unknown and invalid fields', async () => {
      const tooManyTags = Array.from({ length: 21 }, (_, i) => `tag${i}`);
      const bodies: Array<Record<string, unknown>> = [
        { name: 'X', phone: '+919876500111', companyId: s.companyBId },
        { name: 'X', phone: '+919876500111', createdBy: idOf(s.repA3) },
        { name: 'X', phone: 'abc' },
        { name: '', phone: '+919876500111' },
        { name: 'X', phone: '+919876500111', email: 'not-an-email' },
        { name: 'X', phone: '+919876500111', tags: tooManyTags },
        { phone: '+919876500111' },
      ];
      for (const body of bodies) {
        const res = await call('post', BASE, s.adminA).send(body);
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
      }
      expect(await leadsIn(s.companyAId)).toHaveLength(5);
    });

    it('rolls back the lead when the audit write fails', async () => {
      const spy = failNextAuditWrite();
      const res = await call('post', BASE, s.repA1).send({
        name: 'Ghost',
        phone: '+919876500112',
      });
      spy.mockRestore();
      expect(res.status).toBe(500);

      const stored = await runWithTenant(s.companyAId, () =>
        LeadModel.findOne({ phone: '+919876500112' }).lean().exec(),
      );
      expect(stored).toBeNull();
    });
  });

  describe('PATCH /leads/:id', () => {
    it('rep updates an own lead and the change is audited', async () => {
      const res = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.repA1).send({
        name: 'Renamed',
        tags: ['x', 'y'],
        statusId: idOf(s.statusA1),
      });
      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Renamed');
      expect(res.body.tags).toEqual(['x', 'y']);
      expect(res.body.statusId).toBe(idOf(s.statusA1));
      expect(res.body.ownerId).toBe(idOf(s.repA1));

      const logs = await logsFor(s.companyAId);
      expect(logs).toHaveLength(1);
      expect(logs[0]?.action).toBe('lead.update');
      expect(String(logs[0]?.entityId)).toBe(idOf(s.leadRep1));
    });

    it('a no-op update writes no audit entry', async () => {
      const res = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.repA1).send({
        name: 'Lead Rep1',
      });
      expect(res.status).toBe(200);
      expect(await logsFor(s.companyAId)).toHaveLength(0);
    });

    it('null clears altPhone, email and source', async () => {
      const res = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.repA1).send({
        altPhone: null,
        email: null,
        source: null,
      });
      expect(res.status).toBe(200);
      expect(res.body.altPhone).toBeUndefined();
      expect(res.body.email).toBeUndefined();
      expect(res.body.source).toBeUndefined();

      const stored = await leadById(s.companyAId, s.leadRep1);
      expect(stored?.altPhone).toBeUndefined();
      expect(stored?.email).toBeUndefined();
      expect(stored?.source).toBeUndefined();
      expect(await logsFor(s.companyAId)).toHaveLength(1);
    });

    it('manager updates a report\'s lead; rep gets 404 on someone else\'s lead', async () => {
      const manager = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.managerA).send({
        source: 'manager-edit',
      });
      expect(manager.status).toBe(200);
      expect(manager.body.source).toBe('manager-edit');

      const rep = await call('patch', `${BASE}/${idOf(s.leadRep3)}`, s.repA1).send({
        name: 'Hijack',
      });
      expect(rep.status).toBe(404);
      const stored = await leadById(s.companyAId, s.leadRep3);
      expect(stored?.name).toBe('Lead Rep3');
    });

    it('cross-tenant: 404 in both directions and nothing changes', async () => {
      const a = await call('patch', `${BASE}/${idOf(s.leadB)}`, s.adminA).send({ name: 'Hijack' });
      expect(a.status).toBe(404);
      const b = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.adminB).send({
        name: 'Hijack',
      });
      expect(b.status).toBe(404);

      expect((await leadById(s.companyBId, s.leadB))?.name).toBe('Lead B');
      expect((await leadById(s.companyAId, s.leadRep1))?.name).toBe('Lead Rep1');
    });

    it('rejects ownerId, companyId, unknown fields and an empty body', async () => {
      const bodies: Array<Record<string, unknown>> = [
        { ownerId: idOf(s.repA3) },
        { companyId: s.companyBId },
        { createdBy: idOf(s.repA3) },
        {},
      ];
      for (const body of bodies) {
        const res = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.repA1).send(body);
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
      }
    });

    it('duplicate phone is 409 and the lead is unchanged', async () => {
      const res = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.repA1).send({
        phone: '+919876510101',
      });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PHONE_TAKEN');
      expect((await leadById(s.companyAId, s.leadRep1))?.phone).toBe('+919876510103');
      expect(await logsFor(s.companyAId)).toHaveLength(0);
    });

    it('a status from another company is rejected', async () => {
      const res = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.repA1).send({
        statusId: idOf(s.statusB),
      });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_STATUS');
    });

    it('rolls back the update when the audit write fails', async () => {
      const spy = failNextAuditWrite();
      const res = await call('patch', `${BASE}/${idOf(s.leadRep1)}`, s.repA1).send({
        name: 'Should Not Stick',
      });
      spy.mockRestore();
      expect(res.status).toBe(500);
      expect((await leadById(s.companyAId, s.leadRep1))?.name).toBe('Lead Rep1');
    });
  });

  describe('DELETE /leads/:id', () => {
    it('rep gets 403 and the lead stays', async () => {
      const res = await call('delete', `${BASE}/${idOf(s.leadRep1)}`, s.repA1);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('INSUFFICIENT_ROLE');
      expect(await leadById(s.companyAId, s.leadRep1)).not.toBeNull();
    });

    it('manager deletes a report\'s lead and the delete is audited', async () => {
      const res = await call('delete', `${BASE}/${idOf(s.leadRep1)}`, s.managerA);
      expect(res.status).toBe(204);
      expect(await leadById(s.companyAId, s.leadRep1)).toBeNull();

      const logs = await logsFor(s.companyAId);
      expect(logs).toHaveLength(1);
      expect(logs[0]?.action).toBe('lead.delete');
      expect(String(logs[0]?.entityId)).toBe(idOf(s.leadRep1));
    });

    it('manager gets 404 outside the team and the lead stays', async () => {
      const res = await call('delete', `${BASE}/${idOf(s.leadRep3)}`, s.managerA);
      expect(res.status).toBe(404);
      expect(await leadById(s.companyAId, s.leadRep3)).not.toBeNull();
    });

    it('admin deletes any lead of the company', async () => {
      const res = await call('delete', `${BASE}/${idOf(s.leadRep3)}`, s.adminA);
      expect(res.status).toBe(204);
      expect(await leadById(s.companyAId, s.leadRep3)).toBeNull();
    });

    it('cross-tenant: 404 and the other company\'s lead stays', async () => {
      const a = await call('delete', `${BASE}/${idOf(s.leadB)}`, s.adminA);
      expect(a.status).toBe(404);
      const b = await call('delete', `${BASE}/${idOf(s.leadRep1)}`, s.adminB);
      expect(b.status).toBe(404);
      expect(await leadsIn(s.companyBId)).toHaveLength(1);
      expect(await leadsIn(s.companyAId)).toHaveLength(5);
    });

    it('rolls back the delete when the audit write fails', async () => {
      const spy = failNextAuditWrite();
      const res = await call('delete', `${BASE}/${idOf(s.leadRep3)}`, s.adminA);
      spy.mockRestore();
      expect(res.status).toBe(500);
      expect(await leadById(s.companyAId, s.leadRep3)).not.toBeNull();
    });
  });

  describe('POST /leads/:id/assign', () => {
    const assignUrl = (lead: TestLead) => `${BASE}/${idOf(lead)}/assign`;

    it('rep gets 403 even with a valid body', async () => {
      const res = await call('post', assignUrl(s.leadRep1), s.repA1).send({
        ownerId: idOf(s.repA4),
      });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('INSUFFICIENT_ROLE');
      expect((await leadById(s.companyAId, s.leadRep1))?.ownerId.toString()).toBe(idOf(s.repA1));
    });

    it('manager moves a lead inside the team and the move is audited', async () => {
      const res = await call('post', assignUrl(s.leadRep1), s.managerA).send({
        ownerId: idOf(s.repA4),
      });
      expect(res.status).toBe(200);
      expect(res.body.ownerId).toBe(idOf(s.repA4));

      const logs = await logsFor(s.companyAId);
      expect(logs).toHaveLength(1);
      expect(logs[0]?.action).toBe('lead.assign');
      expect(String(logs[0]?.entityId)).toBe(idOf(s.leadRep1));
    });

    it('manager cannot move a lead to someone outside the team', async () => {
      const res = await call('post', assignUrl(s.leadRep1), s.managerA).send({
        ownerId: idOf(s.repA3),
      });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('OWNER_NOT_ALLOWED');
      expect((await leadById(s.companyAId, s.leadRep1))?.ownerId.toString()).toBe(idOf(s.repA1));
    });

    it('manager gets 404 for a lead outside the team', async () => {
      const res = await call('post', assignUrl(s.leadRep3), s.managerA).send({
        ownerId: idOf(s.repA4),
      });
      expect(res.status).toBe(404);
    });

    it('admin assigns to any active user of the company', async () => {
      const res = await call('post', assignUrl(s.leadRep3), s.adminA).send({
        ownerId: idOf(s.repA1),
      });
      expect(res.status).toBe(200);
      expect(res.body.ownerId).toBe(idOf(s.repA1));
    });

    it('rejects an inactive owner and an owner from another company', async () => {
      const inactive = await call('post', assignUrl(s.leadRep3), s.adminA).send({
        ownerId: idOf(s.repA2),
      });
      expect(inactive.status).toBe(400);
      expect(inactive.body.code).toBe('INVALID_OWNER');

      const foreign = await call('post', assignUrl(s.leadRep3), s.adminA).send({
        ownerId: idOf(s.adminB),
      });
      expect(foreign.status).toBe(400);
      expect(foreign.body.code).toBe('INVALID_OWNER');
      expect((await leadById(s.companyAId, s.leadRep3))?.ownerId.toString()).toBe(idOf(s.repA3));
    });

    it('assigning to the current owner is a no-op with no audit entry', async () => {
      const res = await call('post', assignUrl(s.leadRep1), s.adminA).send({
        ownerId: idOf(s.repA1),
      });
      expect(res.status).toBe(200);
      expect(res.body.ownerId).toBe(idOf(s.repA1));
      expect(await logsFor(s.companyAId)).toHaveLength(0);
    });

    it('cross-tenant: 404 and nothing changes', async () => {
      const res = await call('post', assignUrl(s.leadRep1), s.adminB).send({
        ownerId: idOf(s.adminB),
      });
      expect(res.status).toBe(404);
      expect((await leadById(s.companyAId, s.leadRep1))?.ownerId.toString()).toBe(idOf(s.repA1));
    });

    it('rejects a missing ownerId, unknown fields and a malformed ownerId', async () => {
      const bodies: Array<Record<string, unknown>> = [
        {},
        { ownerId: 'nope' },
        { ownerId: idOf(s.repA4), companyId: s.companyBId },
      ];
      for (const body of bodies) {
        const res = await call('post', assignUrl(s.leadRep1), s.adminA).send(body);
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
      }
    });

    it('rolls back the assignment when the audit write fails', async () => {
      const spy = failNextAuditWrite();
      const res = await call('post', assignUrl(s.leadRep1), s.managerA).send({
        ownerId: idOf(s.repA4),
      });
      spy.mockRestore();
      expect(res.status).toBe(500);
      expect((await leadById(s.companyAId, s.leadRep1))?.ownerId.toString()).toBe(idOf(s.repA1));
    });
  });
});
