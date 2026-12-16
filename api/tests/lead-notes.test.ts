import { describe, it, expect, beforeAll, beforeEach, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { AuditLogModel } from '../src/models/audit-log.model';
import { CompanyModel } from '../src/models/company.model';
import { LeadModel } from '../src/models/lead.model';
import { LeadNoteModel } from '../src/models/lead-note.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { UserModel } from '../src/models/user.model';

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

async function makeNote(
  companyId: string,
  lead: TestLead,
  author: TestUser,
  body: string,
) {
  return runWithTenant(companyId, () =>
    LeadNoteModel.create({
      leadId: lead._id,
      authorId: author._id,
      body,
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
  leadRep2: TestLead;
  leadRep3: TestLead;
  leadB: TestLead;
}

describe('Step 3: Lead Notes API', () => {
  let app: ReturnType<typeof createApp>;
  let s: Seed;

  const notesUrl = (leadId: string) => `/api/v1/leads/${leadId}/notes`;
  const idOf = (doc: { _id: mongoose.Types.ObjectId }): string => doc._id.toString();

  function call(method: 'get' | 'post' | 'delete', url: string, user?: TestUser) {
    const req = request(app)[method](url);
    return user ? req.set('Authorization', `Bearer ${tokenFor(user)}`) : req;
  }

  const notesIn = (companyId: string, lead: TestLead) =>
    runWithTenant(companyId, () =>
      LeadNoteModel.find({ leadId: lead._id }).sort({ _id: 1 }).lean().exec(),
    );

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      LeadStatusModel.syncIndexes(),
      LeadModel.syncIndexes(),
      LeadNoteModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
    ]);
    app = createApp();
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Notes Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Notes Beta', plan: 'starter' });
    const companyAId = companyA._id.toString();
    const companyBId = companyB._id.toString();

    const adminA = await makeUser(companyAId, 'Admin A', '+919800001501', 'admin');
    const managerA = await makeUser(companyAId, 'Manager A', '+919800001502', 'manager');
    const repA1 = await makeUser(companyAId, 'Rep A1', '+919800001503', 'rep', {
      managerId: managerA._id,
    });
    const repA2 = await makeUser(companyAId, 'Rep A2', '+919800001504', 'rep', {
      managerId: managerA._id,
      isActive: false,
    });
    const repA3 = await makeUser(companyAId, 'Rep A3', '+919800001505', 'rep');
    const adminB = await makeUser(companyBId, 'Admin B', '+919800001601', 'admin');
    const repB = await makeUser(companyBId, 'Rep B', '+919800001602', 'rep');

    const statusA = await runWithTenant(companyAId, () =>
      LeadStatusModel.create({ name: 'New', position: 0 }),
    );
    const statusB = await runWithTenant(companyBId, () =>
      LeadStatusModel.create({ name: 'New', position: 0 }),
    );

    const leadAdmin = await makeLead(companyAId, adminA, statusA._id, 'Lead Admin', '+919876520101');
    const leadRep1 = await makeLead(companyAId, repA1, statusA._id, 'Lead Rep1', '+919876520102');
    const leadRep2 = await makeLead(companyAId, repA2, statusA._id, 'Lead Rep2', '+919876520103');
    const leadRep3 = await makeLead(companyAId, repA3, statusA._id, 'Lead Rep3', '+919876520104');
    const leadB = await makeLead(companyBId, repB, statusB._id, 'Lead B', '+919876520201');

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
      leadRep2,
      leadRep3,
      leadB,
    };
  });

  describe('Auth guard', () => {
    it('rejects unauthenticated GET and POST requests with 401', async () => {
      const resGet = await call('get', notesUrl(idOf(s.leadRep1)));
      expect(resGet.status).toBe(401);
      expect(resGet.body.code).toBe('MISSING_TOKEN');

      const resPost = await call('post', notesUrl(idOf(s.leadRep1))).send({ body: 'Hello' });
      expect(resPost.status).toBe(401);
      expect(resPost.body.code).toBe('MISSING_TOKEN');
    });
  });

  describe('GET /leads/:id/notes (scope, ordering, pagination)', () => {
    it('allows rep to list notes on own lead, returning oldest first', async () => {
      const n1 = await makeNote(s.companyAId, s.leadRep1, s.repA1, 'First call');
      const n2 = await makeNote(s.companyAId, s.leadRep1, s.managerA, 'Follow-up agreed');

      const res = await call('get', notesUrl(idOf(s.leadRep1)), s.repA1);
      expect(res.status).toBe(200);
      expect(res.body.nextCursor).toBeNull();
      expect(res.body.items).toHaveLength(2);
      expect(res.body.items[0]).toEqual({
        id: idOf(n1),
        companyId: s.companyAId,
        leadId: idOf(s.leadRep1),
        authorId: idOf(s.repA1),
        body: 'First call',
        createdAt: expect.any(String),
      });
      expect(res.body.items[1]?.id).toBe(idOf(n2));
      expect(res.body.items[1]?.body).toBe('Follow-up agreed');
    });

    it('denies rep reading notes on another rep lead with 404 LEAD_NOT_FOUND', async () => {
      await makeNote(s.companyAId, s.leadRep3, s.repA3, 'Private note');
      const res = await call('get', notesUrl(idOf(s.leadRep3)), s.repA1);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('LEAD_NOT_FOUND');
    });

    it('allows manager to read notes for direct reports (including inactive), denies other reps', async () => {
      await makeNote(s.companyAId, s.leadRep1, s.repA1, 'Active report note');
      await makeNote(s.companyAId, s.leadRep2, s.repA2, 'Inactive report note');
      await makeNote(s.companyAId, s.leadRep3, s.repA3, 'Other rep note');

      const res1 = await call('get', notesUrl(idOf(s.leadRep1)), s.managerA);
      expect(res1.status).toBe(200);
      expect(res1.body.items.map((i: { body: string }) => i.body)).toEqual(['Active report note']);

      const res2 = await call('get', notesUrl(idOf(s.leadRep2)), s.managerA);
      expect(res2.status).toBe(200);
      expect(res2.body.items.map((i: { body: string }) => i.body)).toEqual(['Inactive report note']);

      const res3 = await call('get', notesUrl(idOf(s.leadRep3)), s.managerA);
      expect(res3.status).toBe(404);
      expect(res3.body.code).toBe('LEAD_NOT_FOUND');
    });

    it('allows admin to read notes on any lead in the company', async () => {
      await makeNote(s.companyAId, s.leadRep3, s.repA3, 'Rep3 note');
      const res = await call('get', notesUrl(idOf(s.leadRep3)), s.adminA);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]?.body).toBe('Rep3 note');
    });

    it('paginates oldest-first with limit and cursor without duplicates or gaps', async () => {
      for (let i = 1; i <= 5; i += 1) {
        await makeNote(s.companyAId, s.leadRep1, s.repA1, `Note ${i}`);
      }

      const page1 = await call('get', `${notesUrl(idOf(s.leadRep1))}?limit=2`, s.repA1);
      expect(page1.status).toBe(200);
      expect(page1.body.items.map((i: { body: string }) => i.body)).toEqual(['Note 1', 'Note 2']);
      expect(typeof page1.body.nextCursor).toBe('string');

      const page2 = await call(
        'get',
        `${notesUrl(idOf(s.leadRep1))}?limit=2&cursor=${page1.body.nextCursor}`,
        s.repA1,
      );
      expect(page2.status).toBe(200);
      expect(page2.body.items.map((i: { body: string }) => i.body)).toEqual(['Note 3', 'Note 4']);
      expect(typeof page2.body.nextCursor).toBe('string');

      const page3 = await call(
        'get',
        `${notesUrl(idOf(s.leadRep1))}?limit=2&cursor=${page2.body.nextCursor}`,
        s.repA1,
      );
      expect(page3.status).toBe(200);
      expect(page3.body.items.map((i: { body: string }) => i.body)).toEqual(['Note 5']);
      expect(page3.body.nextCursor).toBeNull();
    });

    it('rejects invalid query params (limit > 100, bad cursor, unknown param)', async () => {
      const overLimit = await call('get', `${notesUrl(idOf(s.leadRep1))}?limit=101`, s.repA1);
      expect(overLimit.status).toBe(400);
      expect(overLimit.body.code).toBe('VALIDATION_ERROR');

      const badCursor = await call('get', `${notesUrl(idOf(s.leadRep1))}?cursor=not-an-id`, s.repA1);
      expect(badCursor.status).toBe(400);
      expect(badCursor.body.code).toBe('VALIDATION_ERROR');

      const unknownQuery = await call('get', `${notesUrl(idOf(s.leadRep1))}?companyId=${s.companyBId}`, s.repA1);
      expect(unknownQuery.status).toBe(400);
      expect(unknownQuery.body.code).toBe('VALIDATION_ERROR');
    });

    it('returns empty list when lead has no notes', async () => {
      const res = await call('get', notesUrl(idOf(s.leadRep1)), s.repA1);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    });
  });

  describe('POST /leads/:id/notes (create, scope, transaction, validation)', () => {
    it('creates a note (201), trims body, sets authorId to caller, and bumps lead.updatedAt', async () => {
      const beforeLead = await runWithTenant(s.companyAId, () =>
        LeadModel.findById(s.leadRep1._id).lean().exec(),
      );
      const prevUpdatedAt = (beforeLead?.updatedAt as Date).getTime();

      await new Promise((resolve) => setTimeout(resolve, 15));

      const res = await call('post', notesUrl(idOf(s.leadRep1)), s.repA1).send({
        body: '   Spoke with decision maker   ',
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(String),
        companyId: s.companyAId,
        leadId: idOf(s.leadRep1),
        authorId: idOf(s.repA1),
        body: 'Spoke with decision maker',
        createdAt: expect.any(String),
      });

      const afterLead = await runWithTenant(s.companyAId, () =>
        LeadModel.findById(s.leadRep1._id).lean().exec(),
      );
      expect((afterLead?.updatedAt as Date).getTime()).toBeGreaterThan(prevUpdatedAt);
    });

    it('allows manager to add note on direct report lead with authorId = manager, denies other rep lead', async () => {
      const okRes = await call('post', notesUrl(idOf(s.leadRep1)), s.managerA).send({
        body: 'Manager review note',
      });
      expect(okRes.status).toBe(201);
      expect(okRes.body.authorId).toBe(idOf(s.managerA));

      const deniedRes = await call('post', notesUrl(idOf(s.leadRep3)), s.managerA).send({
        body: 'Should fail',
      });
      expect(deniedRes.status).toBe(404);
      expect(deniedRes.body.code).toBe('LEAD_NOT_FOUND');
    });

    it('allows admin to add note on any company lead with authorId = admin', async () => {
      const res = await call('post', notesUrl(idOf(s.leadRep3)), s.adminA).send({
        body: 'Admin escalation',
      });
      expect(res.status).toBe(201);
      expect(res.body.authorId).toBe(idOf(s.adminA));
    });

    it('denies rep adding a note on another rep lead with 404 LEAD_NOT_FOUND', async () => {
      const res = await call('post', notesUrl(idOf(s.leadAdmin)), s.repA1).send({
        body: 'Unauthorized note',
      });
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('LEAD_NOT_FOUND');
      expect(await notesIn(s.companyAId, s.leadAdmin)).toHaveLength(0);
    });

    it('writes no audit log entries for note creation', async () => {
      const res = await call('post', notesUrl(idOf(s.leadRep1)), s.repA1).send({
        body: 'No audit entry expected',
      });
      expect(res.status).toBe(201);
      const logs = await runWithTenant(s.companyAId, () => AuditLogModel.find({}).lean().exec());
      expect(logs).toHaveLength(0);
    });

    it('rolls back lead.updatedAt if note save fails inside the transaction', async () => {
      const beforeLead = await runWithTenant(s.companyAId, () =>
        LeadModel.findById(s.leadRep1._id).lean().exec(),
      );
      const prevUpdatedAt = (beforeLead?.updatedAt as Date).getTime();

      const spy = jest.spyOn(LeadNoteModel.prototype, 'save').mockImplementationOnce(() => {
        throw new Error('forced save failure');
      });

      const res = await call('post', notesUrl(idOf(s.leadRep1)), s.repA1).send({
        body: 'Should roll back',
      });
      spy.mockRestore();

      expect(res.status).toBe(500);
      const afterLead = await runWithTenant(s.companyAId, () =>
        LeadModel.findById(s.leadRep1._id).lean().exec(),
      );
      expect((afterLead?.updatedAt as Date).getTime()).toBe(prevUpdatedAt);
      expect(await notesIn(s.companyAId, s.leadRep1)).toHaveLength(0);
    });

    it('rejects empty, whitespace-only, >2000 char, and unknown fields (companyId, authorId, leadId)', async () => {
      const emptyRes = await call('post', notesUrl(idOf(s.leadRep1)), s.repA1).send({ body: '' });
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.code).toBe('VALIDATION_ERROR');

      const spacesRes = await call('post', notesUrl(idOf(s.leadRep1)), s.repA1).send({ body: '   ' });
      expect(spacesRes.status).toBe(400);
      expect(spacesRes.body.code).toBe('VALIDATION_ERROR');

      const longRes = await call('post', notesUrl(idOf(s.leadRep1)), s.repA1).send({
        body: 'a'.repeat(2001),
      });
      expect(longRes.status).toBe(400);
      expect(longRes.body.code).toBe('VALIDATION_ERROR');

      for (const extra of [
        { companyId: s.companyBId },
        { authorId: idOf(s.adminA) },
        { leadId: idOf(s.leadAdmin) },
      ]) {
        const unknownRes = await call('post', notesUrl(idOf(s.leadRep1)), s.repA1).send({
          body: 'Valid body',
          ...extra,
        });
        expect(unknownRes.status).toBe(400);
        expect(unknownRes.body.code).toBe('VALIDATION_ERROR');
      }
    });

    it('accepts a 2000-char body', async () => {
      const res = await call('post', notesUrl(idOf(s.leadRep1)), s.repA1).send({
        body: 'x'.repeat(2000),
      });
      expect(res.status).toBe(201);
      expect(res.body.body).toHaveLength(2000);
    });
  });

  describe('Cross-tenant isolation & malformed/missing lead ids', () => {
    it('returns 404 LEAD_NOT_FOUND for cross-tenant GET and POST even for admin', async () => {
      await makeNote(s.companyBId, s.leadB, s.repB, 'Beta secret note');

      const getRes = await call('get', notesUrl(idOf(s.leadB)), s.adminA);
      expect(getRes.status).toBe(404);
      expect(getRes.body.code).toBe('LEAD_NOT_FOUND');

      const postRes = await call('post', notesUrl(idOf(s.leadB)), s.adminA).send({
        body: 'Cross tenant write',
      });
      expect(postRes.status).toBe(404);
      expect(postRes.body.code).toBe('LEAD_NOT_FOUND');

      expect(await notesIn(s.companyBId, s.leadB)).toHaveLength(1);
    });

    it('returns 404 LEAD_NOT_FOUND for malformed and non-existent lead ids', async () => {
      const missingId = new mongoose.Types.ObjectId().toString();

      for (const badId of ['not-an-object-id', missingId]) {
        const getRes = await call('get', notesUrl(badId), s.adminA);
        expect(getRes.status).toBe(404);
        expect(getRes.body.code).toBe('LEAD_NOT_FOUND');

        const postRes = await call('post', notesUrl(badId), s.adminA).send({ body: 'Test' });
        expect(postRes.status).toBe(404);
        expect(postRes.body.code).toBe('LEAD_NOT_FOUND');
      }
    });
  });

  describe('Cascade delete on DELETE /leads/:id', () => {
    it('deletes all notes belonging to the deleted lead without touching other leads notes', async () => {
      await makeNote(s.companyAId, s.leadRep1, s.repA1, 'Rep1 note A');
      await makeNote(s.companyAId, s.leadRep1, s.managerA, 'Rep1 note B');
      await makeNote(s.companyAId, s.leadAdmin, s.adminA, 'Admin note stays');

      const delRes = await call('delete', `/api/v1/leads/${idOf(s.leadRep1)}`, s.managerA);
      expect(delRes.status).toBe(204);

      expect(await notesIn(s.companyAId, s.leadRep1)).toHaveLength(0);
      expect(await notesIn(s.companyAId, s.leadAdmin)).toHaveLength(1);
    });

    it('rolls back note deletion if lead delete transaction fails', async () => {
      await makeNote(s.companyAId, s.leadRep1, s.repA1, 'Keep on rollback');

      const spy = jest.spyOn(AuditLogModel, 'create').mockImplementationOnce((() => {
        throw new Error('forced audit failure');
      }) as never);

      const delRes = await call('delete', `/api/v1/leads/${idOf(s.leadRep1)}`, s.adminA);
      spy.mockRestore();

      expect(delRes.status).toBe(500);
      expect(await notesIn(s.companyAId, s.leadRep1)).toHaveLength(1);
    });
  });
});
