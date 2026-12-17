import { describe, it, expect, beforeEach } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import type { CallDirection, TaskStatus, UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { CallModel } from '../src/models/call.model';
import { CompanyModel } from '../src/models/company.model';
import { UserModel } from '../src/models/user.model';
import { TaskModel } from '../src/models/task.model';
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

describe('GET team activity', () => {
  const app = createApp();
  const url = '/api/v1/reports/team-activity';
  const date = '2026-12-01';
  const get = (user: TestUser) => request(app).get(url).set('Authorization', 'Bearer ' + tokenFor(user));
  let company: string;
  let manager: TestUser;
  let rep: TestUser;
  let admin: TestUser;

  beforeEach(async () => {
    company = String((await CompanyModel.create({ name: 'Reports', plan: 'growth' }))._id);
    manager = await makeUser(company, '+919800002702', 'manager');
    rep = await makeUser(company, '+919800002703', 'rep', manager._id);
    admin = await makeUser(company, '+919800002704', 'admin');
  });

  it('requires manager or admin access', async () => {
    await request(app).get(url).expect(401);
    await get(rep).expect(403);
  });

  it('rejects invalid dates, pagination and tenant overrides', async () => {
    for (const query of [{ date: '2026-02-29' }, { limit: 101 }, { cursor: 'x' }, { companyId: company }]) {
      await get(admin).query(query).expect(400);
    }
  });

  it('limits managers to direct reports and pages only company reps', async () => {
    const other = await makeUser(company, '+919800002705', 'rep');
    const b = await CompanyModel.create({ name: 'Other', plan: 'starter' });
    await makeUser(String(b._id), '+919800002706', 'rep');
    const team = await get(manager).expect(200);
    expect(team.body.items).toEqual([{
      repId: String(rep._id), name: 'rep', callsMade: 0, connectedCalls: 0,
      missedCalls: 0, talkTimeSeconds: 0, followUpsDue: 0,
    }]);
    const first = await get(admin).query({ limit: 1 }).expect(200);
    expect(first.body.nextCursor).toBe(String(rep._id));
    const last = await get(admin).query({ cursor: first.body.nextCursor }).expect(200);
    expect(last.body.items.map((row: { repId: string }) => row.repId)).toEqual([String(other._id)]);
    expect(last.body.nextCursor).toBeNull();
  });

  it('counts calls and pending tasks within the IST day only', async () => {
    const start = Date.parse('2026-11-30T18:30:00Z');
    const day = 86_400_000;
    await runWithTenant(company, async () => {
      const call = (offset: number, direction: CallDirection, durationSeconds: number) =>
        CallModel.create({
          repId: rep._id, startedAt: new Date(start + offset), direction, durationSeconds,
          deviceCallId: String(offset), phone: '+919876530102',
        });
      await call(-1, 'outgoing', 10);
      await call(0, 'outgoing', 20);
      await call(1, 'outgoing', 0);
      await call(2, 'incoming', 30);
      await call(day - 1, 'missed', 0);
      await call(day, 'outgoing', 10);
      const task = (offset: number, status: TaskStatus) => TaskModel.create({
        leadId: new mongoose.Types.ObjectId(), assignedTo: rep._id, title: 'Follow up',
        dueAt: new Date(start + offset), status,
      });
      await task(0, 'pending');
      await task(1, 'completed');
      await task(day, 'pending');
    });
    const result = await get(manager).query({ date }).expect(200);
    expect(result.body).toEqual({
      date, nextCursor: null, items: [{
        repId: String(rep._id), name: 'rep', callsMade: 2, connectedCalls: 1,
        missedCalls: 1, talkTimeSeconds: 50, followUpsDue: 1,
      }],
    });
  });
});
