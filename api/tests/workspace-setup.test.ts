import { describe, expect, it } from '@jest/globals';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { CompanyModel, UserModel, LeadModel, CallModel, TaskModel } from '../src/models';

const app = createApp();
const path = '/api/v1/workspace-setup';
async function workspace(name: string, role: UserRole = 'admin') {
  const companyId = String((await CompanyModel.create({ name }))._id);
  const user = await runWithTenant(companyId, () => UserModel.create({ name, role, phone: '+919800000001' }));
  const token = 'Bearer ' + jwt.sign({ sub: String(user._id), companyId, role, type: 'access' },
    env.JWT_ACCESS_SECRET, { expiresIn: 900 });
  return {
    companyId, userId: user._id,
    get: (suffix = '') => request(app).get(path + suffix).set('Authorization', token),
    patch: (body: Record<string, string>) => request(app).patch(path).set('Authorization', token).send(body),
  };
}

describe('workspace setup', () => {
  it('requires an authenticated administrator for reading and changing the workspace', async () => {
    await request(app).get(path).expect(401);
    await request(app).patch(path).send({ companyName: 'X' }).expect(401);
    for (const role of ['rep', 'manager'] as const) {
      const user = await workspace(role, role);
      await user.get().expect(403);
      await user.patch({ companyName: 'X' }).expect(403);
    }
  });

  it('only renames the authenticated company and rejects extra fields', async () => {
    const a = await workspace('A');
    const b = await workspace('B');
    await a.get('?companyId=' + b.companyId).expect(400);
    await a.patch({ companyName: 'X', companyId: b.companyId }).expect(400);
    await a.patch({ companyName: 'X', plan: 'enterprise' }).expect(400);
    await a.patch({ companyName: '   ' }).expect(400);
    await a.patch({ companyName: '  Updated  ' }).expect(204);
    expect((await a.get()).body.companyName).toBe('Updated');
    expect((await b.get()).body.companyName).toBe('B');
  });

  it('only counts qualifying records from the signed-in workspace', async () => {
    const a = await workspace('A');
    const b = await workspace('B');
    const empty = { hasTeammate: false, hasLead: false, hasSyncedCall: false, hasFollowUp: false };
    await runWithTenant(a.companyId, async () => {
      const rep = await UserModel.create({ name: 'Rep', phone: '+919800000002', invitationExpiresAt: new Date(0) });
      const lead = await LeadModel.create({ name: 'Lead', ownerId: rep._id, createdBy: a.userId,
        statusId: new Types.ObjectId(), phone: '+919800000003' });
      const call = await CallModel.create({ repId: rep._id, phone: lead.phone, direction: 'incoming',
        startedAt: new Date(), durationSeconds: 12, deviceCallId: 'example' });
      const task = await TaskModel.create({ leadId: lead._id, assignedTo: rep._id, title: 'Call',
        dueAt: new Date(), status: 'cancelled' });
      expect((await a.get()).body).toEqual({ companyName: 'A', ...empty, hasLead: true });
      rep.invitationExpiresAt = new Date(Date.now() + 60000);
      await rep.save();
      call.leadId = lead._id;
      await call.save();
      task.status = 'pending';
      await task.save();
    });
    const result = await a.get().expect(200);
    expect(result.headers['cache-control']).toContain('no-store');
    expect(result.body).toEqual({ companyName: 'A', hasTeammate: true, hasLead: true, hasSyncedCall: true, hasFollowUp: true });
    expect((await b.get()).body).toEqual({ companyName: 'B', ...empty });
  });
});
