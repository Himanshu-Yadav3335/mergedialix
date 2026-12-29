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
import { LeadModel } from '../src/models/lead.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { activityWindow, getAlerts } from '../src/services/alerts.service';
import { getDashboard } from '../src/services/dashboard.service';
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

  describe('sales analytics', () => {
    const path = '/api/v1/reports/analytics';
    const range = { from: date, to: '2026-12-03' };
    const read = (user: TestUser) => request(app).get(path).set('Authorization', 'Bearer ' + tokenFor(user));

    it('groups current lead stages and connected outgoing durations by IST day', async () => {
      const start = Date.parse('2026-11-30T18:30Z');
      const second = await makeUser(company, '+919800002712', 'rep');
      await runWithTenant(company, async () => {
        const won = await LeadStatusModel.create({ name: 'Won', position: 1 });
        const fresh = await LeadStatusModel.create({ name: 'New', position: 0 });
        for (const [i, status] of [won, fresh, won, won].entries()) {
          await LeadModel.create({ ownerId: i === 2 ? second._id : rep._id, statusId: status._id,
            name: 'Example', createdBy: admin._id, phone: '+91980000272' + i,
            createdAt: new Date(start + (i === 3 ? -1 : i * 86400000)) });
        }
        for (const [i, direction] of (['outgoing', 'missed', 'outgoing', 'incoming', 'outgoing'] as const).entries()) {
          await CallModel.create({ repId: rep._id, deviceCallId: String(i), phone: '+919876530102',
            startedAt: new Date(start + (i === 4 ? 3 * 86400000 : i)), direction, durationSeconds: i === 2 ? 0 : 12 });
        }
      });
      const { body } = await read(manager).query(range).expect(200);
      expect(body.totals).toEqual({ leads: 2, converted: 1, outgoing: 2, connected: 1, talkSeconds: 12, missed: 1 });
      expect(body.trend).toMatchObject([{ date, leads: 1, converted: 1 }, { leads: 1, converted: 0 }, { leads: 0 }]);
      expect(body.stages).toMatchObject([{ name: 'New', count: 1 }, { name: 'Won', count: 1 }]);
      expect(body.leaders).toHaveLength(1);
      const all = await read(admin).query({ ...range, interval: 'month' }).expect(200);
      expect(all.body.trend).toMatchObject([{ leads: 3, converted: 2 }]);
      expect(all.body.leaders[0].id).toBe(String(rep._id));
      const custom = await read(admin).query({ ...range, stageId: body.stages[0].id }).expect(200);
      expect(custom.body.totals.converted).toBe(1);
      await read(manager).query({ ...range, repId: second.id }).expect(404);
    });

    it('rejects cross-company filters and rep access for the chart and CSV', async () => {
      const other = String(new mongoose.Types.ObjectId());
      const outsider = await makeUser(other, '+919800002709', 'rep');
      const foreign = await runWithTenant(other, () => LeadStatusModel.create({ name: 'Secret', position: 0 }));
      for (const format of ['json', 'csv']) {
        await read(rep).query({ ...range, format }).expect(403);
        await read(admin).query({ ...range, format, repId: outsider.id }).expect(404);
        await read(admin).query({ ...range, format, stageId: foreign.id }).expect(404);
        const result = await read(admin).query({ ...range, format }).expect(200);
        expect(result.text).not.toContain('Secret');
      }
    });

    it('fills partial calendar weeks and marks conversion unavailable without a Won stage', async () => {
      const result = await read(admin).query({ ...range, to: '2026-12-07', interval: 'week' }).expect(200);
      expect(result.body.stageId).toBeNull();
      expect(result.body.trend).toMatchObject([{ date, leads: 0 }, { date: '2026-12-07', leads: 0 }]);
    });

    it('bounds ranges and accepts only supported filters', async () => {
      await read(admin).query({ ...range, to: '2028-01-01' }).expect(400);
      await read(admin).query({ ...range, interval: 'year' }).expect(400);
      await read(admin).query({ ...range, companyId: company }).expect(400);
    });

    it('exports all reps with spreadsheet-safe labels even beyond the top ten', async () => {
      for (let i = 0; i < 10; i++) await makeUser(company, '+91980000273' + i, 'rep');
      await runWithTenant(company, () => LeadStatusModel.create({ name: '=Example', position: 0 }));
      const result = await read(admin).query(range).expect(200);
      expect(result.body.leaders).toHaveLength(10);
      expect(result.body.repCount).toBe(11);
      const csv = await read(admin).query({ ...range, format: 'csv' }).expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.text.match(/,Rep,/g)).toHaveLength(11);
      expect(csv.text).toContain("'=Example");
    });
  });

  describe('GET dashboard', () => {
    const overview = '/api/v1/reports/dashboard';
    const read = (user: TestUser) => request(app).get(overview).set('Authorization', 'Bearer ' + tokenFor(user));

    it('requires a session and rejects company and role overrides', async () => {
      await request(app).get(overview).expect(401);
      await read(rep).query({ companyId: company }).expect(400);
      await read(rep).query({ role: 'admin' }).expect(400);
    });

    it('scopes every dashboard section to the caller and company', async () => {
      const other = await makeUser(company, '+919800002705', 'rep');
      const b = String((await CompanyModel.create({ name: 'Other' }))._id);
      const foreign = await makeUser(b, '+919800002706', 'rep');
      for (const [tenant, people] of [[company, [rep, manager, other]], [b, [foreign]]] as const) {
        await runWithTenant(tenant, async () => {
          const status = await LeadStatusModel.create({ name: 'New', position: 0 });
          for (const user of people) {
            const lead = await LeadModel.create({
              ownerId: user._id, createdBy: user._id, phone: user.phone, name: 'Sample', statusId: status._id,
            });
            await CallModel.create({
              repId: user._id, deviceCallId: 'one', phone: user.phone, durationSeconds: 10,
              direction: 'outgoing', startedAt: new Date(),
            });
            for (const offset of [-60000, 60000]) {
              await TaskModel.create({
                assignedTo: user._id, leadId: lead._id, title: 'Call', dueAt: new Date(Date.now() + offset),
              });
            }
          }
        });
      }
      for (const [user, count] of [[rep, 1], [manager, 2], [admin, 3], [foreign, 1]] as const) {
        const { body } = await read(user).expect(200);
        expect(body.pipeline).toMatchObject([{ count }]);
        expect(body.sources).toEqual([{ source: null, count }]);
        expect(body.activity).toHaveLength(7);
        expect(body.activity.reduce((n: number, item: { made: number }) => n + item.made, 0)).toBe(count);
        expect(body.overdue).toBe(count);
        expect(body.nextTasks).toHaveLength(count);
      }
    });

    it('ranks the top five sources with deterministic ties and combines blank and missing values', async () => {
      await runWithTenant(company, async () => {
        const status = await LeadStatusModel.create({ name: 'New', position: 0 });
        for (const [i, source] of ['Z', 'A', 'C', 'B', 'D', 'Z', 'Z', '', undefined].entries()) {
          await LeadModel.create({
            ownerId: rep._id, createdBy: rep._id, phone: '+91980000271' + i,
            name: 'Sample', statusId: status._id, source,
          });
        }
      });
      const { body } = await read(rep).expect(200);
      expect(body.sources).toEqual([
        { source: 'Z', count: 3 }, { source: null, count: 2 },
        { source: 'A', count: 1 }, { source: 'B', count: 1 }, { source: 'C', count: 1 },
      ]);
      expect(body.pipeline).toMatchObject([{ count: 9 }]);
    });

    it('uses IST days, counts positive outgoing durations and limits the upcoming list', async () => {
      await runWithTenant(company, async () => {
        const now = new Date('2026-12-31T18:29:00Z');
        const leadId = new mongoose.Types.ObjectId();
        for (const [i, offset] of [-1, 0, 60000, 60001, 60002, 60003, 60004].entries()) {
          await TaskModel.create({ leadId, assignedTo: rep._id, title: String(i), dueAt: new Date(+now + offset) });
        }
        await TaskModel.create({ leadId, assignedTo: rep._id, title: 'Done', dueAt: now, status: 'completed' });
        for (const [i, offset] of [-1, 0, 1, 2].entries()) {
          await CallModel.create({
            repId: rep._id, deviceCallId: String(i), phone: rep.phone, direction: i === 3 ? 'incoming' : 'outgoing',
            durationSeconds: i === 1 ? 0 : 15, startedAt: new Date(Date.parse('2026-12-24T18:30Z') + offset),
          });
        }
        const data = await getDashboard({ role: 'rep', userId: String(rep._id), companyId: company }, now);
        expect(data.activity[0]).toEqual({ date: '2026-12-25', made: 2, connected: 1 });
        expect(data.activity[6]).toEqual({ date: '2026-12-31', made: 0, connected: 0 });
        expect(data.overdue).toBe(1);
        expect(data.remainingToday).toBe(1);
        expect(data.nextTasks.map(task => task.title)).toEqual(['1', '2', '3', '4', '5']);
      });
    });
  });

  describe('workspace alerts', () => {
    const endpoint = '/api/v1/reports/alerts';
    const read = (actor: TestUser, path = endpoint) =>
      request(app).get(path).set('Authorization', 'Bearer ' + tokenFor(actor));
    const snapshot = (actor: TestUser, now: Date, afterRep?: string) =>
      runWithTenant(company, () => getAlerts({
        companyId: company, role: actor.role, userId: String(actor._id),
      }, { afterRep }, now));

    it('requires a session and rejects scope overrides and malformed cursors', async () => {
      await request(app).get(endpoint).expect(401);
      for (const query of [{ companyId: company }, { managerId: company }, { afterRep: 'bad' }]) {
        await read(manager).query(query).expect(400);
      }
    });

    it('limits task alerts and task links by tenant and assignee, including manager self', async () => {
      const other = await makeUser(company, '+919800002705', 'rep');
      const b = await CompanyModel.create({ name: 'Foreign', plan: 'starter' });
      const outside = await makeUser(String(b._id), '+919800002706', 'rep');
      const task = (actor: TestUser, title: string, status: TaskStatus = 'pending', offset = -60000) =>
        runWithTenant(String(actor.companyId), () => TaskModel.create({
          assignedTo: actor._id, leadId: new mongoose.Types.ObjectId(), title, status,
          dueAt: new Date(Date.now() + offset),
        }));
      const mine = await task(rep, 'Rep task');
      await task(manager, 'Manager task');
      const unrelated = await task(other, 'Unrelated');
      const foreign = await task(outside, 'Foreign');
      await task(rep, 'Done', 'completed');
      await task(rep, 'Later', 'pending', 60000);
      for (const [actor, count] of [[rep, 1], [manager, 2], [admin, 3]] as const) {
        const response = await read(actor).expect(200);
        expect(response.body.overdueCount).toBe(count);
        expect(response.body.overdue).toHaveLength(count);
        expect(response.body.overdue[0]).toMatchObject({ title: 'Rep task', assignee: 'rep' });
        expect(response.text).not.toContain('Foreign');
        const tasks = (id: string) => read(actor, '/api/v1/tasks').query({ due: 'overdue', taskId: id });
        expect((await tasks(String(foreign._id)).expect(200)).body.items).toEqual([]);
        expect((await tasks(String(mine._id)).expect(200)).body.items).toHaveLength(1);
        if (actor !== admin) expect((await tasks(String(unrelated._id)).expect(200)).body.items).toEqual([]);
      }
    });

    it('uses a full weekday window in IST and stops at shift end', () => {
      const at = (time: string) => activityWindow(new Date('2030-01-07T' + time + '+05:30'));
      expect(at('10:59:59')).toBeNull();
      expect(at('11:00:00')).toEqual(new Date('2030-01-07T09:00:00+05:30'));
      expect(at('17:59:59')).not.toBeNull();
      expect(at('18:00:00')).toBeNull();
      expect(activityWindow(new Date('2030-01-06T12:00:00+05:30'))).toBeNull();
    });

    it('counts only logged outgoing attempts in scope and suppresses disabled reps and rep viewers', async () => {
      const now = new Date('2030-01-07T12:00:00+05:30');
      const other = await makeUser(company, '+919800002705', 'rep');
      const b = await CompanyModel.create({ name: 'Foreign', plan: 'starter' });
      await makeUser(String(b._id), '+919800002706', 'rep');
      const call = (direction: CallDirection, offset: number) => runWithTenant(company, () => CallModel.create({
        direction, durationSeconds: 0, deviceCallId: String(offset), phone: rep.phone, repId: rep._id,
        startedAt: new Date(now.getTime() + offset),
      }));
      await call('outgoing', -7200001);
      await call('incoming', -1000);
      await call('outgoing', 1);
      expect((await snapshot(admin, now)).inactiveCount).toBe(2);
      expect((await snapshot(manager, now)).inactive).toEqual([{ id: String(rep._id), name: 'rep' }]);
      expect((await snapshot(rep, now)).inactiveCount).toBe(0);
      await call('outgoing', -7200000);
      expect((await snapshot(manager, now)).inactive).toEqual([]);
      await runWithTenant(company, () => UserModel.updateOne({ _id: other._id }, { isActive: false }).exec());
      expect((await snapshot(admin, now)).inactiveCount).toBe(0);
    });

    it('keeps full counts across bounded previews and clears resolved tasks', async () => {
      const now = new Date('2030-01-07T12:00:00+05:30');
      for (let i = 0; i < 9; i++) {
        await makeUser(company, '+91980000271' + i, 'rep', manager._id);
        await runWithTenant(company, () => TaskModel.create({
          assignedTo: rep._id, leadId: new mongoose.Types.ObjectId(), title: String(i),
          dueAt: new Date(now.getTime() - i - 1),
        }));
      }
      const first = await snapshot(manager, now);
      expect(first.overdueCount).toBe(9);
      expect(first.overdue).toHaveLength(8);
      expect(first.overdue[0]?.title).toBe('8');
      expect(first.inactiveCount).toBe(10);
      expect(first.inactive).toHaveLength(8);
      const next = await snapshot(manager, now, first.nextRep!);
      expect(next.nextRep).toBeNull();
      expect(new Set([...first.inactive, ...next.inactive].map(row => row.id)).size).toBe(10);
      await runWithTenant(company, () => TaskModel.updateOne({ _id: first.overdue[0]!.id }, { status: 'completed' }).exec());
      expect((await snapshot(manager, now)).overdueCount).toBe(8);
    });
  });

  describe('advanced reports', () => {
    const range = { from: date, to: '2026-12-02' };
    const download = (user: TestUser) => request(app).get('/api/v1/reports/export')
      .set('Authorization', 'Bearer ' + tokenFor(user));

    it('validates complete ordered ranges and rejects pagination on exports', async () => {
      for (const query of [{ from: date }, { to: date }, { ...range, date }, { ...range, to: '2026-11-30' },
        { ...range, managerId: 'bad' }, { ...range, repId: 'bad' }]) {
        await get(admin).query(query).expect(400);
      }
      await download(admin).query({ ...range, limit: 1 }).expect(400);
      await download(admin).query({ ...range, companyId: company }).expect(400);
      await download(admin).query({ ...range, to: '2026-11-30' }).expect(400);
    });

    it('scopes team and rep filters on both endpoints', async () => {
      const other = await makeUser(company, '+919800002705', 'rep');
      const foreign = String((await CompanyModel.create({ name: 'Other', plan: 'starter' }))._id);
      const outsider = await makeUser(foreign, '+919800002706', 'manager');
      const outsideRep = await makeUser(foreign, '+919800002707', 'rep', outsider._id);
      await request(app).get('/api/v1/reports/export').query(range).expect(401);
      for (const read of [get, download]) {
        await read(rep).query(range).expect(403);
        await read(manager).query({ ...range, managerId: String(outsider._id) }).expect(403);
        await read(manager).query({ ...range, repId: String(other._id) }).expect(404);
        await read(admin).query({ ...range, repId: String(outsideRep._id) }).expect(404);
        await read(admin).query({ ...range, managerId: String(outsider._id) }).expect(404);
        await read(admin).query({ ...range, managerId: String(manager._id), repId: String(other._id) }).expect(404);
      }
      const team = await get(admin).query({ ...range, managerId: String(manager._id) }).expect(200);
      expect(team.body.repCount).toBe(1);
      expect(team.body.items[0].repId).toBe(String(rep._id));
    });

    it('totals every page over inclusive IST days and filters individual reps', async () => {
      const second = await makeUser(company, '+919800002705', 'rep');
      await runWithTenant(company, async () => {
        for (const [i, time] of ['2026-11-30T18:29:59Z', '2026-11-30T18:30:00Z',
          '2026-12-02T18:29:59.999Z', '2026-12-02T18:30:00Z'].entries()) {
          await CallModel.create({ repId: i < 2 ? rep._id : second._id, startedAt: new Date(time),
            direction: 'outgoing', durationSeconds: 20, deviceCallId: String(i), phone: '+919876530102' });
        }
        await TaskModel.create({ leadId: new mongoose.Types.ObjectId(), assignedTo: second._id,
          title: 'Call back', dueAt: new Date('2026-12-02T18:29:59Z'), status: 'pending' });
      });
      const first = await get(admin).query({ ...range, limit: 1 }).expect(200);
      expect(first.body.totals).toEqual({ callsMade: 2, connectedCalls: 2, talkTimeSeconds: 40,
        followUpsDue: 1, missedCalls: 0 });
      expect(first.body.items).toHaveLength(1);
      const last = await get(admin).query({ ...range, cursor: first.body.nextCursor }).expect(200);
      expect(last.body.totals).toEqual(first.body.totals);
      expect(last.body.items[0].repId).toBe(String(second._id));
      const single = await get(admin).query({ ...range, repId: String(rep._id) }).expect(200);
      expect(single.body.totals.callsMade).toBe(1);
      expect(single.body.totals.followUpsDue).toBe(0);
      const csv = await download(admin).query(range).expect(200);
      expect(csv.text).toContain('2026-12-01,2026-12-02,"rep",1,1,20,0,1');
    });

    it('exports scoped CSV, quotes names and neutralizes formulas', async () => {
      await makeUser(company, '+919800002705', 'rep');
      await runWithTenant(company, () => UserModel.updateOne({ _id: rep._id }, { name: '=TEST("a,b")' }).exec());
      const file = await download(manager).query(range).expect(200);
      expect(file.headers['content-type']).toMatch(/^text\/csv/);
      expect(file.headers['content-disposition']).toContain('team-2026-12-01-2026-12-02.csv');
      expect(file.text.trim().split('\r\n')).toHaveLength(2);
      expect(file.text).toContain(`"'=TEST(""a,b"")",0,0,0,0,0`);
    });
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
