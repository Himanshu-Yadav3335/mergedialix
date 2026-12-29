import { beforeEach, describe, expect, it } from '@jest/globals';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { UserModel } from '../src/models/user.model';
import { AttendanceModel } from '../src/models/attendance.model';
import { attendanceMonth, changeAttendance, teamAttendance } from '../src/services/attendance.service';
import type { ScopeAuth } from '../src/services/role-scope.service';

const companyId = String(new Types.ObjectId());
const other = String(new Types.ObjectId());
const app = createApp();
const path = '/api/v1/attendance';
const date = '2026-12-29';
const at = (time: string) => new Date(date + 'T' + time + '+05:30');
const token = (auth: ScopeAuth) => 'Bearer ' + jwt.sign({
  sub: auth.userId, companyId: auth.companyId, role: auth.role, type: 'access',
}, env.JWT_ACCESS_SECRET, { expiresIn: 900 });
async function person(name: string, role: UserRole, n: number, manager?: string, tenant = companyId) {
  const row = await runWithTenant(tenant, () => UserModel.create({
    name, role, managerId: manager, phone: '+919800008' + String(n).padStart(3, '0'), createdAt: new Date('2025-01-01'),
  }));
  return { userId: String(row._id), companyId: tenant, role };
}

describe('attendance', () => {
  let rep: ScopeAuth, manager: ScopeAuth, admin: ScopeAuth;
  beforeEach(async () => {
    manager = await person('Manager', 'manager', 1);
    rep = await person('=Test Rep', 'rep', 2, manager.userId);
    admin = await person('Admin', 'admin', 3);
  });
  const get = (user: ScopeAuth, suffix = '') => request(app).get(path + suffix).set('Authorization', token(user));
  const post = (user: ScopeAuth) => request(app).post(path).set('Authorization', token(user));

  it('records real server time and atomically rejects competing actions', async () => {
    const { body } = await get(rep).expect(200);
    const start = { action: 'check-in', date: body.today.date, version: 0 };
    const pair = await Promise.all([post(rep).send(start), post(rep).send(start)]);
    expect(pair.map(r => r.status).sort()).toEqual([204, 409]);
    const pause = { ...start, action: 'start-break', version: 1 };
    await post(rep).send(pause).expect(204);
    await post(rep).send(pause).expect(409);
    await post(rep).send({ ...pause, action: 'end-break', version: 2 }).expect(204);
    await post(rep).send({ ...pause, action: 'check-out', version: 3 }).expect(204);
    expect((await get(rep)).body.today).toMatchObject({ state: 'Checked out', version: 4 });
    await post(rep).send(start).expect(409);
  });

  it('deducts repeated breaks including one open at checkout, with late status retained', async () => {
    await runWithTenant(companyId, async () => {
      await changeAttendance(rep, { action: 'check-in', date, version: 0 }, at('09:10'));
      await changeAttendance(rep, { action: 'start-break', date, version: 1 }, at('10:00'));
      await changeAttendance(rep, { action: 'end-break', date, version: 2 }, at('10:15'));
      await changeAttendance(rep, { action: 'start-break', date, version: 3 }, at('11:00'));
      const during = await attendanceMonth(rep, {}, at('11:20'));
      expect(during.today).toMatchObject({ state: 'On break', workSeconds: 5700, breakSeconds: 2100 });
      await changeAttendance(rep, { action: 'check-out', date, version: 4 }, at('11:30'));
      expect((await attendanceMonth(rep, {}, at('18:30'))).today).toMatchObject({
        state: 'Checked out', breakSeconds: 2700, workSeconds: 5700, late: true,
      });
    });
  });

  it('reports absences only after the weekday shift and avoids invented historical hours', async () => {
    await runWithTenant(companyId, async () => {
      await changeAttendance(rep, { action: 'check-in', date, version: 0 }, at('09:00:59'));
      expect((await teamAttendance(manager, { date }, at('17:59'))).totals).toMatchObject({ present: 1, absent: 0, late: 0 });
      expect((await teamAttendance(manager, { date }, at('18:00'))).totals.absent).toBe(1);
      const month = await attendanceMonth(rep, {}, new Date('2026-12-30T00:00:01+05:30'));
      expect(month.days[28]).toMatchObject({ state: 'Incomplete', workSeconds: null });
      expect(month.days[27]?.state).toBe('Untracked');
      expect(month.days[26]?.state).toBe('Off');
      expect(month.days[30]?.state).toBe('Upcoming');
      expect(month.today.state).toBe('Not checked in');
      expect((await attendanceMonth(rep, { month: '2028-02' })).days).toHaveLength(29);
    });
  });

  it('denies impersonation, stale dates, invalid transitions and malformed filters', async () => {
    const { body } = await get(rep);
    const data = { action: 'check-in', date: body.today.date, version: 0 };
    await post(rep).send({ ...data, employeeId: admin.userId }).expect(400);
    await post(rep).send({ ...data, companyId: other }).expect(400);
    await post(rep).send({ ...data, checkIn: new Date() }).expect(400);
    await post(rep).send({ ...data, date: '2000-01-01' }).expect(409);
    await post(rep).send({ ...data, action: 'end-break' }).expect(409);
    await get(manager, '/team').query({ date: '2026-02-30' }).expect(400);
    await get(admin).query({ month: '2026-13' }).expect(400);
    await get(rep).query({ employeeId: manager.userId }).expect(404);
    await request(app).get(path).expect(401);
  });

  it('isolates all routes by tenant and manager, including calendar and exports', async () => {
    const outsider = await person('Other company', 'rep', 4, undefined, other);
    const separate = await person('Other team', 'rep', 5);
    const today = (await get(outsider)).body.today.date;
    await post(outsider).send({ action: 'check-in', date: today, version: 0 }).expect(204);
    for (const suffix of ['', '/team', '/export']) {
      const query = suffix === '/team' ? { date: today } : { month: today.slice(0, 7) };
      await get(admin, suffix).query({ ...query, employeeId: outsider.userId }).expect(404);
      await get(manager, suffix).query({ ...query, employeeId: separate.userId }).expect(404);
      await get(manager, suffix).query({ ...query, employeeId: rep.userId }).expect(200);
      if (suffix) await get(rep, suffix).query(query).expect(403);
    }
    const team = await get(admin, '/team').query({ date: today }).expect(200);
    expect(team.body.totals).toMatchObject({ employees: 4, present: 0 });
    const csv = await get(manager, '/export').query({ month: today.slice(0, 7) }).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain("'=Test Rep");
    expect(csv.text).not.toContain('Other company');
    expect(csv.text).not.toContain('Other team');
    expect(await runWithTenant(companyId, () => AttendanceModel.countDocuments().exec())).toBe(0);
  });

  it('keeps team counts stable across cursor pages and excludes unaccepted invitations', async () => {
    for (let i = 10; i < 29; i++) await person('Example', 'rep', i, manager.userId);
    await runWithTenant(companyId, () => UserModel.create({ name: 'Invited', phone: '+919800008039',
      managerId: manager.userId, role: 'rep', invitationHash: 'pending' }));
    const first = await get(manager, '/team').query({ date }).expect(200);
    expect(first.body.items).toHaveLength(20);
    expect(first.body.totals.employees).toBe(21);
    const last = await get(manager, '/team').query({ date, cursor: first.body.nextCursor }).expect(200);
    expect(last.body.items).toHaveLength(1);
    expect(last.body.totals).toEqual(first.body.totals);
    expect(last.body.nextCursor).toBeNull();
  });
});
