import { describe, it, expect, beforeAll, beforeEach } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { CallModel } from '../src/models/call.model';
import { CompanyModel } from '../src/models/company.model';
import { LeadModel } from '../src/models/lead.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { UserModel } from '../src/models/user.model';

const CALLS = '/api/v1/calls';
const EXCLUDED = '/api/v1/users/me/excluded-numbers';
const LEAD_PHONE = '+919876530102';
const OTHER_PHONE = '+919876530103';

async function makeUser(
  companyId: string,
  phone: string,
  role: UserRole,
  managerId?: mongoose.Types.ObjectId,
) {
  return runWithTenant(companyId, () =>
    UserModel.create({ name: role, phone, role, ...(managerId ? { managerId } : {}) }),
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

const entry = (deviceCallId: string, extra: Record<string, unknown> = {}) => ({
  deviceCallId,
  phone: LEAD_PHONE,
  direction: 'outgoing',
  startedAt: '2026-12-01T10:00:00+05:30',
  durationSeconds: 60,
  ...extra,
});

describe('Step 4: Call sync API', () => {
  let app: ReturnType<typeof createApp>;
  let companyAId: string;
  let admin: TestUser;
  let manager: TestUser;
  let rep: TestUser;
  let otherRep: TestUser;
  let adminB: TestUser;
  let leadId: string;

  function api(method: 'get' | 'post' | 'patch' | 'put' | 'delete', url: string, user?: TestUser) {
    const req = request(app)[method](url);
    return user ? req.set('Authorization', `Bearer ${tokenFor(user)}`) : req;
  }
  const sync = (user: TestUser, calls: unknown[]) =>
    api('post', `${CALLS}/sync`, user).send({ calls });
  const firstId = async (user: TestUser): Promise<string> =>
    (await api('get', CALLS, user)).body.items[0].id;

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      LeadStatusModel.syncIndexes(),
      LeadModel.syncIndexes(),
      CallModel.syncIndexes(),
    ]);
    app = createApp();
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Calls Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Calls Beta', plan: 'starter' });
    companyAId = companyA._id.toString();

    admin = await makeUser(companyAId, '+919800002701', 'admin');
    manager = await makeUser(companyAId, '+919800002702', 'manager');
    rep = await makeUser(companyAId, '+919800002703', 'rep', manager._id);
    otherRep = await makeUser(companyAId, '+919800002704', 'rep');
    adminB = await makeUser(companyB._id.toString(), '+919800002801', 'admin');

    const lead = await runWithTenant(companyAId, async () => {
      const status = await LeadStatusModel.create({ name: 'New', position: 0 });
      return LeadModel.create({
        ownerId: rep._id,
        statusId: status._id,
        name: 'Lead',
        phone: LEAD_PHONE,
        createdBy: rep._id,
      });
    });
    leadId = lead._id.toString();
  });

  it('requires a token', async () => {
    expect((await api('get', CALLS)).status).toBe(401);
  });

  it('creates calls and links them to a lead by phone', async () => {
    const res = await sync(rep, [entry('a', { phone: '9876530102' }), entry('b', { phone: OTHER_PHONE })]);
    expect(res.status).toBe(200);
    expect(res.body.results.map((r: { status: string }) => r.status)).toEqual(['created', 'created']);

    const linked = await api('get', `${CALLS}?leadId=${leadId}`, rep);
    expect(linked.body.items).toHaveLength(1);
    expect(linked.body.items[0]).toMatchObject({ phone: LEAD_PHONE, repId: rep._id.toString() });
  });

  it('does not duplicate or overwrite on retry', async () => {
    await sync(rep, [entry('a')]);
    const id = await firstId(rep);
    await api('patch', `${CALLS}/${id}`, rep).send({ disposition: 'interested', note: 'Call again' });

    const retry = await sync(rep, [entry('a', { durationSeconds: 999 })]);
    expect(retry.body.results[0].status).toBe('duplicate');

    const list = await api('get', CALLS, rep);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({
      durationSeconds: 60,
      disposition: 'interested',
      note: 'Call again',
    });
  });

  it('reports invalid entries without failing the batch', async () => {
    const res = await sync(rep, [entry('a', { phone: '123' }), { bad: true }, entry('c')]);
    expect(res.body.results.map((r: { status: string }) => r.status)).toEqual([
      'invalid',
      'invalid',
      'created',
    ]);
  });

  it('rejects an empty or oversized batch and unknown fields', async () => {
    expect((await sync(rep, [])).status).toBe(400);
    expect((await sync(rep, Array.from({ length: 101 }, (_, i) => entry(`x${i}`)))).status).toBe(400);
    const extra = await api('post', `${CALLS}/sync`, rep).send({ calls: [entry('a')], companyId: 'x' });
    expect(extra.status).toBe(400);
  });

  it('does not store calls to excluded numbers', async () => {
    const put = await api('put', EXCLUDED, rep).send({ numbers: ['9876530103', OTHER_PHONE] });
    expect(put.body.numbers).toEqual([OTHER_PHONE]);
    expect((await api('get', EXCLUDED, rep)).body.numbers).toEqual([OTHER_PHONE]);

    const res = await sync(rep, [entry('a', { phone: OTHER_PHONE })]);
    expect(res.body.results[0].status).toBe('excluded');
    expect((await api('get', CALLS, rep)).body.items).toHaveLength(0);
  });

  it('keeps each excluded list private and validates it', async () => {
    await api('put', EXCLUDED, rep).send({ numbers: [OTHER_PHONE] });
    expect((await api('get', EXCLUDED, otherRep)).body.numbers).toEqual([]);
    expect((await api('put', EXCLUDED, rep).send({ numbers: ['abc'] })).status).toBe(400);
  });

  it('applies role scope to the list', async () => {
    await sync(rep, [entry('a')]);
    await sync(otherRep, [entry('b')]);
    const count = async (user: TestUser) => (await api('get', CALLS, user)).body.items.length;

    expect(await count(rep)).toBe(1);
    expect(await count(manager)).toBe(1);
    expect(await count(admin)).toBe(2);
    expect(await count(adminB)).toBe(0);
    const spoof = await api('get', `${CALLS}?repId=${otherRep._id.toString()}`, rep);
    expect(spoof.body.items).toHaveLength(0);
  });

  it('paginates newest first, including equal start times', async () => {
    await sync(rep, [
      entry('old', { startedAt: '2026-11-01T10:00:00Z' }),
      entry('same1'),
      entry('same2'),
    ]);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const url: string = `${CALLS}?limit=1${cursor ? `&cursor=${cursor}` : ''}`;
      const res = await api('get', url, rep);
      seen.push(res.body.items[0].deviceCallId);
      cursor = res.body.nextCursor;
    } while (cursor && seen.length < 5);

    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(3);
    expect(seen[2]).toBe('old');
  });

  it('returns 404 when updating a call outside the scope', async () => {
    await sync(rep, [entry('a')]);
    const id = await firstId(rep);
    for (const user of [otherRep, adminB]) {
      const res = await api('patch', `${CALLS}/${id}`, user).send({ note: 'no' });
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('CALL_NOT_FOUND');
    }
    expect((await api('patch', `${CALLS}/bad`, rep).send({ note: 'no' })).status).toBe(404);
  });

  it('lets a manager update and clear fields, and validates them', async () => {
    await sync(rep, [entry('a')]);
    const id = await firstId(rep);
    await api('patch', `${CALLS}/${id}`, manager).send({ note: 'Checked', disposition: 'busy' });
    const cleared = await api('patch', `${CALLS}/${id}`, manager).send({ note: null });
    expect(cleared.body.note).toBeUndefined();
    expect(cleared.body.disposition).toBe('busy');
    expect((await api('patch', `${CALLS}/${id}`, rep).send({ disposition: 'x' })).status).toBe(400);
    expect((await api('patch', `${CALLS}/${id}`, rep).send({})).status).toBe(400);
  });

  it('keeps call history when the lead is deleted', async () => {
    await sync(rep, [entry('a')]);
    expect((await api('delete', `/api/v1/leads/${leadId}`, admin)).status).toBe(204);
    const list = await api('get', CALLS, rep);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].leadId).toBeUndefined();
  });
});
