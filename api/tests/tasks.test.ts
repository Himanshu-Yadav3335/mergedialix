import { describe, it, expect, beforeAll, beforeEach, afterEach, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import type { TaskStatus, UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { AuditLogModel } from '../src/models/audit-log.model';
import { CompanyModel } from '../src/models/company.model';
import { LeadModel } from '../src/models/lead.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { TaskModel } from '../src/models/task.model';
import { UserModel } from '../src/models/user.model';
import { taskClock } from '../src/services/tasks.service';

const BASE = '/api/v1/tasks';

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

async function makeLead(
  companyId: string,
  owner: TestUser,
  statusId: mongoose.Types.ObjectId,
  name: string,
  phone: string,
) {
  return runWithTenant(companyId, () =>
    LeadModel.create({
      ownerId: owner._id,
      statusId,
      name,
      phone,
      createdBy: owner._id,
    }),
  );
}
type TestLead = Awaited<ReturnType<typeof makeLead>>;

async function makeTask(
  companyId: string,
  lead: TestLead,
  assignee: TestUser,
  title: string,
  dueAt: Date,
  opts: { status?: TaskStatus; note?: string; completedAt?: Date } = {},
) {
  return runWithTenant(companyId, () =>
    TaskModel.create({
      leadId: lead._id,
      assignedTo: assignee._id,
      title,
      dueAt,
      status: opts.status ?? 'pending',
      ...(opts.note ? { note: opts.note } : {}),
      ...(opts.completedAt ? { completedAt: opts.completedAt } : {}),
    }),
  );
}

interface Seed {
  companyAId: string;
  companyBId: string;
  adminA: TestUser;
  managerA: TestUser;
  repA1: TestUser; // report of managerA
  repA2: TestUser; // report of managerA, inactive
  repA3: TestUser; // not a report of managerA
  adminB: TestUser;
  repB: TestUser;
  leadAdmin: TestLead;
  leadRep1: TestLead;
  leadRep3: TestLead;
  leadB: TestLead;
}

describe('Step 3: Tasks API', () => {
  let app: ReturnType<typeof createApp>;
  let s: Seed;

  describe('Follow-up calendar', () => {
    const url = BASE + '/calendar';
    const range = { from: '2028-02-01', to: '2028-02-29' };

    it('includes both IST boundaries and counts pending tasks independently of pagination', async () => {
      const start = Date.parse('2028-01-31T18:30:00Z');
      const end = Date.parse('2028-02-29T18:30:00Z');
      for (const time of [start - 1, start, start, end - 1, end]) {
        await makeTask(s.companyAId, s.leadRep1, s.repA1, String(time), new Date(time));
      }
      for (const status of ['cancelled', 'completed'] as const) {
        await makeTask(s.companyAId, s.leadRep1, s.repA1, status, new Date(start), { status });
      }
      await call('get', url, s.repA1).query(range).expect(200, { '2028-02-01': 2, '2028-02-29': 1 });
      const first = await call('get', BASE, s.repA1).query({ ...range, limit: 1 }).expect(200);
      expect(first.body.items).toMatchObject([{ title: String(start) }]);
      const next = await call('get', BASE, s.repA1).query({ ...range, cursor: first.body.nextCursor }).expect(200);
      expect(next.body.items).toMatchObject([{ title: String(start) }, { title: String(end - 1) }]);
      expect(next.body.items[0].id).not.toBe(first.body.items[0].id);
    });

    it('isolates company and role scope for both daily counts and selected-day tasks', async () => {
      const day = { from: range.from, to: range.from };
      const date = new Date(range.from);
      await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Own', date);
      await makeTask(s.companyAId, s.leadRep1, s.managerA, 'Team', date);
      await makeTask(s.companyAId, s.leadRep3, s.repA3, 'Outside team', date);
      await makeTask(s.companyBId, s.leadB, s.repB, 'Foreign', date);
      for (const [user, count] of [[s.repA1, 1], [s.managerA, 2], [s.adminA, 3]] as const) {
        await call('get', url, user).query(day).expect(200, { [day.from]: count });
        const list = await call('get', BASE, user).query(day).expect(200);
        expect(list.body.items).toHaveLength(count);
        expect(list.body.items.map((item: { title: string }) => item.title)).not.toContain('Foreign');
      }
      await call('get', url).query(day).expect(401);
      await call('get', url, s.adminA).query({ ...day, companyId: s.companyBId }).expect(400);
    });

    it('rejects invalid, incomplete, oversized and conflicting filters', async () => {
      for (const query of [
        { from: range.from }, { to: range.to }, { ...range, to: '2028-02-30' },
        { ...range, to: '2028-01-31' }, { ...range, to: '2028-03-03' }, { ...range, due: 'today' },
      ]) {
        await call('get', url, s.repA1).query(query).expect(400);
        await call('get', BASE, s.repA1).query(query).expect(400);
      }
    });
  });

  const idOf = (doc: { _id: mongoose.Types.ObjectId }): string => doc._id.toString();

  function call(method: 'get' | 'post' | 'patch' | 'delete', url: string, user?: TestUser) {
    const req = request(app)[method](url);
    return user ? req.set('Authorization', `Bearer ${tokenFor(user)}`) : req;
  }

  const tasksForLead = (companyId: string, lead: TestLead) =>
    runWithTenant(companyId, () => TaskModel.find({ leadId: lead._id }).lean().exec());

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      LeadStatusModel.syncIndexes(),
      LeadModel.syncIndexes(),
      TaskModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
    ]);
    app = createApp();
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Tasks Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Tasks Beta', plan: 'starter' });
    const companyAId = companyA._id.toString();
    const companyBId = companyB._id.toString();

    const adminA = await makeUser(companyAId, 'Admin A', '+919800002501', 'admin');
    const managerA = await makeUser(companyAId, 'Manager A', '+919800002502', 'manager');
    const repA1 = await makeUser(companyAId, 'Rep A1', '+919800002503', 'rep', {
      managerId: managerA._id,
    });
    const repA2 = await makeUser(companyAId, 'Rep A2', '+919800002504', 'rep', {
      managerId: managerA._id,
      isActive: false,
    });
    const repA3 = await makeUser(companyAId, 'Rep A3', '+919800002505', 'rep');
    const adminB = await makeUser(companyBId, 'Admin B', '+919800002601', 'admin');
    const repB = await makeUser(companyBId, 'Rep B', '+919800002602', 'rep');

    const statusA = await runWithTenant(companyAId, () =>
      LeadStatusModel.create({ name: 'New', position: 0 }),
    );
    const statusB = await runWithTenant(companyBId, () =>
      LeadStatusModel.create({ name: 'New', position: 0 }),
    );

    const leadAdmin = await makeLead(companyAId, adminA, statusA._id, 'Lead Admin', '+919876530101');
    const leadRep1 = await makeLead(companyAId, repA1, statusA._id, 'Lead Rep1', '+919876530102');
    const leadRep3 = await makeLead(companyAId, repA3, statusA._id, 'Lead Rep3', '+919876530103');
    const leadB = await makeLead(companyBId, repB, statusB._id, 'Lead B', '+919876530201');

    s = {
      companyAId,
      companyBId,
      adminA,
      managerA,
      repA1,
      repA2,
      repA3,
      adminB,
      repB,
      leadAdmin,
      leadRep1,
      leadRep3,
      leadB,
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Auth guard', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await call('get', BASE);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('MISSING_TOKEN');
    });
  });

  describe('GET /tasks (role scope, due filters with IST midnight, cursor pagination)', () => {
    it('enforces rep, manager (including inactive reports), and admin visibility scope', async () => {
      const due = new Date('2026-12-20T10:00:00+05:30');
      await makeTask(s.companyAId, s.leadAdmin, s.adminA, 'Admin task', due);
      await makeTask(s.companyAId, s.leadRep1, s.managerA, 'Manager task', due);
      await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Rep1 task', due);
      await makeTask(s.companyAId, s.leadRep1, s.repA2, 'Rep2 inactive task', due);
      await makeTask(s.companyAId, s.leadRep3, s.repA3, 'Rep3 task', due);
      await makeTask(s.companyBId, s.leadB, s.repB, 'Company B task', due);

      const repRes = await call('get', BASE, s.repA1);
      expect(repRes.status).toBe(200);
      expect(repRes.body.items.map((t: { title: string }) => t.title)).toEqual(['Rep1 task']);

      const mgrRes = await call('get', BASE, s.managerA);
      expect(mgrRes.status).toBe(200);
      expect(mgrRes.body.items.map((t: { title: string }) => t.title).sort()).toEqual([
        'Manager task',
        'Rep1 task',
        'Rep2 inactive task',
      ]);

      const adminRes = await call('get', BASE, s.adminA);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.items.map((t: { title: string }) => t.title).sort()).toEqual([
        'Admin task',
        'Manager task',
        'Rep1 task',
        'Rep2 inactive task',
        'Rep3 task',
      ]);
    });

    it('filters due=overdue|today|upcoming using Asia/Kolkata midnight boundary (pending only)', async () => {
      // 2026-12-16T18:29:00.000Z == 2026-12-16T23:59:00+05:30 (1 minute before IST midnight)
      jest.spyOn(taskClock, 'now').mockReturnValue(new Date('2026-12-16T18:29:00.000Z'));

      await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Overdue', new Date('2026-12-16T18:28:59.000Z'));
      await makeTask(
        s.companyAId,
        s.leadRep1,
        s.repA1,
        'Overdue completed',
        new Date('2026-12-16T18:00:00.000Z'),
        { status: 'completed', completedAt: new Date('2026-12-16T18:05:00.000Z') },
      );
      await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Today', new Date('2026-12-16T18:29:30.000Z'));
      await makeTask(
        s.companyAId,
        s.leadRep1,
        s.repA1,
        'Today cancelled',
        new Date('2026-12-16T18:29:45.000Z'),
        { status: 'cancelled' },
      );
      // Exactly 00:00:00+05:30 next day belongs to upcoming, not today
      await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Upcoming midnight', new Date('2026-12-16T18:30:00.000Z'));

      const overdueRes = await call('get', `${BASE}?due=overdue`, s.repA1);
      expect(overdueRes.status).toBe(200);
      expect(overdueRes.body.items.map((t: { title: string }) => t.title)).toEqual(['Overdue']);

      const todayRes = await call('get', `${BASE}?due=today`, s.repA1);
      expect(todayRes.status).toBe(200);
      expect(todayRes.body.items.map((t: { title: string }) => t.title)).toEqual(['Today']);

      const upcomingRes = await call('get', `${BASE}?due=upcoming`, s.repA1);
      expect(upcomingRes.status).toBe(200);
      expect(upcomingRes.body.items.map((t: { title: string }) => t.title)).toEqual(['Upcoming midnight']);

      // Without due filter, all statuses are returned
      const allRes = await call('get', BASE, s.repA1);
      expect(allRes.status).toBe(200);
      expect(allRes.body.items).toHaveLength(5);
    });

    it('paginates deterministically by dueAt then _id even when multiple tasks share the same dueAt', async () => {
      const sameDue = new Date('2026-12-20T10:00:00+05:30');
      const earlierDue = new Date('2026-12-19T10:00:00+05:30');
      const laterDue = new Date('2026-12-21T10:00:00+05:30');

      const tEarly = await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Early', earlierDue);
      const tTie1 = await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Tie 1', sameDue);
      const tTie2 = await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Tie 2', sameDue);
      const tTie3 = await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Tie 3', sameDue);
      const tLate = await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Late', laterDue);

      const page1 = await call('get', `${BASE}?limit=2`, s.repA1);
      expect(page1.status).toBe(200);
      expect(page1.body.items.map((t: { id: string }) => t.id)).toEqual([idOf(tEarly), idOf(tTie1)]);
      expect(typeof page1.body.nextCursor).toBe('string');

      const page2 = await call('get', `${BASE}?limit=2&cursor=${page1.body.nextCursor}`, s.repA1);
      expect(page2.status).toBe(200);
      expect(page2.body.items.map((t: { id: string }) => t.id)).toEqual([idOf(tTie2), idOf(tTie3)]);
      expect(typeof page2.body.nextCursor).toBe('string');

      const page3 = await call('get', `${BASE}?limit=2&cursor=${page2.body.nextCursor}`, s.repA1);
      expect(page3.status).toBe(200);
      expect(page3.body.items.map((t: { id: string }) => t.id)).toEqual([idOf(tLate)]);
      expect(page3.body.nextCursor).toBeNull();
    });

    it('rejects invalid query params (bad cursor, limit > 100, unknown query key)', async () => {
      const badCursor = await call('get', `${BASE}?cursor=not-valid`, s.repA1);
      expect(badCursor.status).toBe(400);
      expect(badCursor.body.code).toBe('VALIDATION_ERROR');

      const overLimit = await call('get', `${BASE}?limit=101`, s.repA1);
      expect(overLimit.status).toBe(400);
      expect(overLimit.body.code).toBe('VALIDATION_ERROR');

      const unknownQuery = await call('get', `${BASE}?companyId=${s.companyBId}`, s.repA1);
      expect(unknownQuery.status).toBe(400);
      expect(unknownQuery.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /tasks?leadId=', () => {
    const due = new Date('2026-12-20T10:00:00+05:30');
    const titles = (body: { items: { title: string }[] }) => body.items.map((t) => t.title);

    beforeEach(async () => {
      await makeTask(s.companyAId, s.leadRep1, s.repA1, 'Rep1 on lead1', due);
      await makeTask(s.companyAId, s.leadRep1, s.adminA, 'Admin on lead1', due);
      await makeTask(s.companyAId, s.leadRep3, s.repA3, 'Rep3 on lead3', due);
      await makeTask(s.companyBId, s.leadB, s.repB, 'B task', due);
    });

    const list = (user: TestUser, lead: TestLead, extra = '') =>
      call('get', `${BASE}?leadId=${idOf(lead)}${extra}`, user);

    it('returns only that lead, within the role scope', async () => {
      const admin = await list(s.adminA, s.leadRep1);
      expect(admin.status).toBe(200);
      expect(titles(admin.body)).toEqual(['Rep1 on lead1', 'Admin on lead1']);
      expect(titles((await list(s.managerA, s.leadRep1)).body)).toEqual(['Rep1 on lead1']);
      expect(titles((await list(s.repA1, s.leadRep1)).body)).toEqual(['Rep1 on lead1']);
      expect(titles((await list(s.repA1, s.leadRep3)).body)).toEqual([]);
    });

    it('returns an empty list for cross-tenant and unknown leads', async () => {
      expect(titles((await list(s.adminA, s.leadB)).body)).toEqual([]);
      expect(titles((await list(s.adminB, s.leadRep1)).body)).toEqual([]);
      const unknown = await call('get', `${BASE}?leadId=${new mongoose.Types.ObjectId()}`, s.adminA);
      expect(unknown.status).toBe(200);
      expect(unknown.body.items).toEqual([]);
    });

    it('rejects a malformed leadId', async () => {
      const res = await call('get', `${BASE}?leadId=nope`, s.adminA);
      expect(res.status).toBe(400);
    });

    it('works with due, limit and cursor', async () => {
      jest.spyOn(taskClock, 'now').mockReturnValue(new Date('2026-12-25T10:00:00+05:30'));
      const first = await list(s.adminA, s.leadRep1, '&due=overdue&limit=1');
      expect(titles(first.body)).toEqual(['Rep1 on lead1']);
      const second = await list(
        s.adminA,
        s.leadRep1,
        `&due=overdue&limit=1&cursor=${first.body.nextCursor}`,
      );
      expect(titles(second.body)).toEqual(['Admin on lead1']);
      expect(second.body.nextCursor).toBeNull();
      jest.restoreAllMocks();
    });
  });

  describe('POST /tasks (create, role assignment, lead scope, transaction)', () => {
    it('creates a task (201), defaults assignedTo to caller, and bumps lead.updatedAt', async () => {
      const beforeLead = await runWithTenant(s.companyAId, () =>
        LeadModel.findById(s.leadRep1._id).lean().exec(),
      );
      const prevUpdatedAt = (beforeLead?.updatedAt as Date).getTime();
      await new Promise((resolve) => setTimeout(resolve, 15));

      const res = await call('post', BASE, s.repA1).send({
        leadId: idOf(s.leadRep1),
        title: '  Follow up call  ',
        note: '  Ask for budget confirmation  ',
        dueAt: '2026-12-20T11:30:00+05:30',
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(String),
        companyId: s.companyAId,
        leadId: idOf(s.leadRep1),
        assignedTo: idOf(s.repA1),
        title: 'Follow up call',
        note: 'Ask for budget confirmation',
        dueAt: '2026-12-20T06:00:00.000Z',
        status: 'pending',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });

      const afterLead = await runWithTenant(s.companyAId, () =>
        LeadModel.findById(s.leadRep1._id).lean().exec(),
      );
      expect((afterLead?.updatedAt as Date).getTime()).toBeGreaterThan(prevUpdatedAt);
    });

    it('enforces assignee role and active-user rules (403 ASSIGNEE_NOT_ALLOWED / 400 INVALID_ASSIGNEE)', async () => {
      const repAssignOther = await call('post', BASE, s.repA1).send({
        leadId: idOf(s.leadRep1),
        title: 'Task',
        dueAt: '2026-12-20T10:00:00+05:30',
        assignedTo: idOf(s.managerA),
      });
      expect(repAssignOther.status).toBe(403);
      expect(repAssignOther.body.code).toBe('ASSIGNEE_NOT_ALLOWED');

      const mgrAssignTeam = await call('post', BASE, s.managerA).send({
        leadId: idOf(s.leadRep1),
        title: 'Manager to rep',
        dueAt: '2026-12-20T10:00:00+05:30',
        assignedTo: idOf(s.repA1),
      });
      expect(mgrAssignTeam.status).toBe(201);
      expect(mgrAssignTeam.body.assignedTo).toBe(idOf(s.repA1));

      const mgrAssignNonReport = await call('post', BASE, s.managerA).send({
        leadId: idOf(s.leadRep1),
        title: 'Task',
        dueAt: '2026-12-20T10:00:00+05:30',
        assignedTo: idOf(s.repA3),
      });
      expect(mgrAssignNonReport.status).toBe(403);
      expect(mgrAssignNonReport.body.code).toBe('ASSIGNEE_NOT_ALLOWED');

      const adminAssignInactive = await call('post', BASE, s.adminA).send({
        leadId: idOf(s.leadRep1),
        title: 'Task',
        dueAt: '2026-12-20T10:00:00+05:30',
        assignedTo: idOf(s.repA2),
      });
      expect(adminAssignInactive.status).toBe(400);
      expect(adminAssignInactive.body.code).toBe('INVALID_ASSIGNEE');

      const adminAssignOtherCompany = await call('post', BASE, s.adminA).send({
        leadId: idOf(s.leadRep1),
        title: 'Task',
        dueAt: '2026-12-20T10:00:00+05:30',
        assignedTo: idOf(s.repB),
      });
      expect(adminAssignOtherCompany.status).toBe(400);
      expect(adminAssignOtherCompany.body.code).toBe('INVALID_ASSIGNEE');
    });

    it('returns 404 LEAD_NOT_FOUND for out-of-scope, cross-tenant, or missing leadId', async () => {
      const repOutOfScope = await call('post', BASE, s.repA1).send({
        leadId: idOf(s.leadAdmin),
        title: 'Task',
        dueAt: '2026-12-20T10:00:00+05:30',
      });
      expect(repOutOfScope.status).toBe(404);
      expect(repOutOfScope.body.code).toBe('LEAD_NOT_FOUND');

      const crossTenant = await call('post', BASE, s.adminA).send({
        leadId: idOf(s.leadB),
        title: 'Task',
        dueAt: '2026-12-20T10:00:00+05:30',
      });
      expect(crossTenant.status).toBe(404);
      expect(crossTenant.body.code).toBe('LEAD_NOT_FOUND');

      const missingLead = await call('post', BASE, s.adminA).send({
        leadId: new mongoose.Types.ObjectId().toString(),
        title: 'Task',
        dueAt: '2026-12-20T10:00:00+05:30',
      });
      expect(missingLead.status).toBe(404);
      expect(missingLead.body.code).toBe('LEAD_NOT_FOUND');
    });

    it('rolls back lead.updatedAt when task save fails inside the transaction', async () => {
      const beforeLead = await runWithTenant(s.companyAId, () =>
        LeadModel.findById(s.leadRep1._id).lean().exec(),
      );
      const prevUpdatedAt = (beforeLead?.updatedAt as Date).getTime();

      const spy = jest.spyOn(TaskModel.prototype, 'save').mockImplementationOnce(() => {
        throw new Error('forced save failure');
      });

      const res = await call('post', BASE, s.repA1).send({
        leadId: idOf(s.leadRep1),
        title: 'Should roll back',
        dueAt: '2026-12-20T10:00:00+05:30',
      });
      spy.mockRestore();

      expect(res.status).toBe(500);
      const afterLead = await runWithTenant(s.companyAId, () =>
        LeadModel.findById(s.leadRep1._id).lean().exec(),
      );
      expect((afterLead?.updatedAt as Date).getTime()).toBe(prevUpdatedAt);
      expect(await tasksForLead(s.companyAId, s.leadRep1)).toHaveLength(0);
    });

    it('rejects invalid inputs and unknown fields (companyId, dueAt without offset, oversized fields)', async () => {
      const badDueAt = await call('post', BASE, s.repA1).send({
        leadId: idOf(s.leadRep1),
        title: 'Task',
        dueAt: '2026-12-20T10:00:00',
      });
      expect(badDueAt.status).toBe(400);
      expect(badDueAt.body.code).toBe('VALIDATION_ERROR');

      const longTitle = await call('post', BASE, s.repA1).send({
        leadId: idOf(s.leadRep1),
        title: 'a'.repeat(201),
        dueAt: '2026-12-20T10:00:00+05:30',
      });
      expect(longTitle.status).toBe(400);
      expect(longTitle.body.code).toBe('VALIDATION_ERROR');

      const longNote = await call('post', BASE, s.repA1).send({
        leadId: idOf(s.leadRep1),
        title: 'Valid',
        note: 'a'.repeat(2001),
        dueAt: '2026-12-20T10:00:00+05:30',
      });
      expect(longNote.status).toBe(400);
      expect(longNote.body.code).toBe('VALIDATION_ERROR');

      const withCompanyId = await call('post', BASE, s.repA1).send({
        leadId: idOf(s.leadRep1),
        title: 'Valid',
        dueAt: '2026-12-20T10:00:00+05:30',
        companyId: s.companyBId,
      });
      expect(withCompanyId.status).toBe(400);
      expect(withCompanyId.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('PATCH /tasks/:id & POST /tasks/:id/complete', () => {
    it('updates title, clears note with null, reassigns within scope, and cancels task', async () => {
      const task = await makeTask(
        s.companyAId,
        s.leadRep1,
        s.repA1,
        'Initial title',
        new Date('2026-12-20T10:00:00+05:30'),
        { note: 'Initial note' },
      );

      const clearRes = await call('patch', `${BASE}/${idOf(task)}`, s.managerA).send({
        title: 'Updated title',
        note: null,
        assignedTo: idOf(s.managerA),
      });
      expect(clearRes.status).toBe(200);
      expect(clearRes.body.title).toBe('Updated title');
      expect(clearRes.body.note).toBeUndefined();
      expect(clearRes.body.assignedTo).toBe(idOf(s.managerA));

      const cancelRes = await call('patch', `${BASE}/${idOf(task)}`, s.managerA).send({
        status: 'cancelled',
      });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.status).toBe('cancelled');
    });

    it('rejects PATCH with completed status or empty body', async () => {
      const task = await makeTask(
        s.companyAId,
        s.leadRep1,
        s.repA1,
        'Pending',
        new Date('2026-12-20T10:00:00+05:30'),
      );

      const badStatus = await call('patch', `${BASE}/${idOf(task)}`, s.repA1).send({
        status: 'completed',
      });
      expect(badStatus.status).toBe(400);
      expect(badStatus.body.code).toBe('VALIDATION_ERROR');

      const emptyPatch = await call('patch', `${BASE}/${idOf(task)}`, s.repA1).send({});
      expect(emptyPatch.status).toBe(400);
      expect(emptyPatch.body.code).toBe('VALIDATION_ERROR');
    });

    it('completes a task, returns unchanged if already completed, and returns 409 TASK_CLOSED for closed tasks', async () => {
      const task = await makeTask(
        s.companyAId,
        s.leadRep1,
        s.repA1,
        'To complete',
        new Date('2026-12-20T10:00:00+05:30'),
      );

      const completeRes1 = await call('post', `${BASE}/${idOf(task)}/complete`, s.repA1);
      expect(completeRes1.status).toBe(200);
      expect(completeRes1.body.status).toBe('completed');
      expect(typeof completeRes1.body.completedAt).toBe('string');

      const completeRes2 = await call('post', `${BASE}/${idOf(task)}/complete`, s.repA1);
      expect(completeRes2.status).toBe(200);
      expect(completeRes2.body.completedAt).toBe(completeRes1.body.completedAt);

      const patchCompleted = await call('patch', `${BASE}/${idOf(task)}`, s.repA1).send({
        title: 'Cannot edit',
      });
      expect(patchCompleted.status).toBe(409);
      expect(patchCompleted.body.code).toBe('TASK_CLOSED');

      const cancelled = await makeTask(
        s.companyAId,
        s.leadRep1,
        s.repA1,
        'Cancelled',
        new Date('2026-12-20T10:00:00+05:30'),
        { status: 'cancelled' },
      );

      const patchCancelled = await call('patch', `${BASE}/${idOf(cancelled)}`, s.repA1).send({
        title: 'Cannot edit',
      });
      expect(patchCancelled.status).toBe(409);
      expect(patchCancelled.body.code).toBe('TASK_CLOSED');

      const completeCancelled = await call('post', `${BASE}/${idOf(cancelled)}/complete`, s.repA1);
      expect(completeCancelled.status).toBe(409);
      expect(completeCancelled.body.code).toBe('TASK_CLOSED');
    });

    it('returns 404 TASK_NOT_FOUND for cross-tenant, out-of-scope, or malformed task ids', async () => {
      const taskB = await makeTask(
        s.companyBId,
        s.leadB,
        s.repB,
        'Beta task',
        new Date('2026-12-20T10:00:00+05:30'),
      );
      const taskAdmin = await makeTask(
        s.companyAId,
        s.leadAdmin,
        s.adminA,
        'Admin task',
        new Date('2026-12-20T10:00:00+05:30'),
      );

      for (const badId of [idOf(taskB), idOf(taskAdmin), 'not-an-id']) {
        const user = badId === idOf(taskAdmin) ? s.repA1 : s.adminA;

        const patchRes = await call('patch', `${BASE}/${badId}`, user).send({ title: 'X' });
        expect(patchRes.status).toBe(404);
        expect(patchRes.body.code).toBe('TASK_NOT_FOUND');

        const completeRes = await call('post', `${BASE}/${badId}/complete`, user);
        expect(completeRes.status).toBe(404);
        expect(completeRes.body.code).toBe('TASK_NOT_FOUND');
      }
    });
  });

  describe('Cascade delete on DELETE /leads/:id', () => {
    it('deletes all tasks belonging to the deleted lead without affecting other leads', async () => {
      await makeTask(
        s.companyAId,
        s.leadRep1,
        s.repA1,
        'LeadRep1 task 1',
        new Date('2026-12-20T10:00:00+05:30'),
      );
      await makeTask(
        s.companyAId,
        s.leadRep1,
        s.managerA,
        'LeadRep1 task 2',
        new Date('2026-12-21T10:00:00+05:30'),
      );
      await makeTask(
        s.companyAId,
        s.leadAdmin,
        s.adminA,
        'LeadAdmin task stays',
        new Date('2026-12-20T10:00:00+05:30'),
      );

      const delRes = await call('delete', `/api/v1/leads/${idOf(s.leadRep1)}`, s.managerA);
      expect(delRes.status).toBe(204);

      expect(await tasksForLead(s.companyAId, s.leadRep1)).toHaveLength(0);
      expect(await tasksForLead(s.companyAId, s.leadAdmin)).toHaveLength(1);
    });

    it('rolls back task deletion if lead delete transaction fails', async () => {
      await makeTask(
        s.companyAId,
        s.leadRep1,
        s.repA1,
        'Keep on rollback',
        new Date('2026-12-20T10:00:00+05:30'),
      );

      const spy = jest.spyOn(AuditLogModel, 'create').mockImplementationOnce((() => {
        throw new Error('forced audit failure');
      }) as never);

      const delRes = await call('delete', `/api/v1/leads/${idOf(s.leadRep1)}`, s.adminA);
      spy.mockRestore();

      expect(delRes.status).toBe(500);
      expect(await tasksForLead(s.companyAId, s.leadRep1)).toHaveLength(1);
    });
  });
});
