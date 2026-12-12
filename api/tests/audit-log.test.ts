import { describe, it, expect, beforeAll, beforeEach, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { TenantContextError } from '../src/errors/app-error';
import { AuditLogModel } from '../src/models/audit-log.model';
import { CompanyModel } from '../src/models/company.model';
import { RefreshTokenModel } from '../src/models/refresh-token.model';
import { UserModel } from '../src/models/user.model';
import { writeAuditLog } from '../src/services/audit-log.service';

const BASE = '/api/v1/users';

async function makeUser(companyId: string, name: string, phone: string, role: UserRole) {
  return runWithTenant(companyId, () => UserModel.create({ name, phone, role }));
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

describe('Phase 2 E: audit log for the Users API', () => {
  let app: ReturnType<typeof createApp>;
  let companyAId: string;
  let companyBId: string;
  let adminA: TestUser;
  let adminA2: TestUser;
  let repA1: TestUser;
  let repA3: TestUser;
  let adminB: TestUser;

  const idOf = (user: TestUser): string => user._id.toString();

  function call(method: 'get' | 'post' | 'patch', url: string, user: TestUser) {
    return request(app)[method](url).set('Authorization', `Bearer ${tokenFor(user)}`);
  }

  const logsFor = (companyId: string) =>
    runWithTenant(companyId, () => AuditLogModel.find({}).sort({ createdAt: 1 }).lean().exec());

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      RefreshTokenModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
    ]);
    app = createApp();
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Audit Alpha', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Audit Beta', plan: 'starter' });
    companyAId = companyA._id.toString();
    companyBId = companyB._id.toString();

    adminA = await makeUser(companyAId, 'Admin A', '+919800000601', 'admin');
    adminA2 = await makeUser(companyAId, 'Admin A2', '+919800000602', 'admin');
    repA1 = await makeUser(companyAId, 'Rep A1', '+919800000603', 'rep');
    repA3 = await makeUser(companyAId, 'Rep A3', '+919800000604', 'rep');
    adminB = await makeUser(companyBId, 'Admin B', '+919800000701', 'admin');
  });

  it('writes user.create with actor, company, entity and the new user id', async () => {
    const res = await call('post', BASE, adminA).send({
      name: 'New Rep',
      phone: '+919876500001',
      role: 'rep',
    });
    expect(res.status).toBe(201);

    const logs = await logsFor(companyAId);
    expect(logs).toHaveLength(1);
    const log = logs[0]!;
    expect(log.action).toBe('user.create');
    expect(log.entity).toBe('User');
    expect(String(log.actorId)).toBe(idOf(adminA));
    expect(String(log.entityId)).toBe(res.body.id);
    expect(String(log.companyId)).toBe(companyAId);

    // Only ids and the action name are stored, never personal data.
    expect(JSON.stringify(log)).not.toContain('+919876500001');
    expect(JSON.stringify(log)).not.toContain('New Rep');
  });

  it('writes user.update when something changed', async () => {
    const res = await call('patch', `${BASE}/${idOf(repA3)}`, adminA).send({ name: 'Renamed' });
    expect(res.status).toBe(200);

    const logs = await logsFor(companyAId);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.action).toBe('user.update');
    expect(String(logs[0]!.actorId)).toBe(idOf(adminA));
    expect(String(logs[0]!.entityId)).toBe(idOf(repA3));
  });

  it('writes no entry when an update sends the same values', async () => {
    const res = await call('patch', `${BASE}/${idOf(repA3)}`, adminA).send({
      name: 'Rep A3',
      phone: '+919800000604',
    });
    expect(res.status).toBe(200);
    expect(await logsFor(companyAId)).toHaveLength(0);
  });

  it('writes user.deactivate', async () => {
    const res = await call('post', `${BASE}/${idOf(repA1)}/deactivate`, adminA);
    expect(res.status).toBe(200);

    const logs = await logsFor(companyAId);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.action).toBe('user.deactivate');
    expect(String(logs[0]!.actorId)).toBe(idOf(adminA));
    expect(String(logs[0]!.entityId)).toBe(idOf(repA1));
  });

  it('writes no second entry when deactivating an already inactive user', async () => {
    const url = `${BASE}/${idOf(repA1)}/deactivate`;
    expect((await call('post', url, adminA)).status).toBe(200);
    expect((await call('post', url, adminA)).status).toBe(200);
    expect(await logsFor(companyAId)).toHaveLength(1);
  });

  it('writes no entry for failed operations', async () => {
    const duplicate = await call('post', BASE, adminA).send({
      name: 'Dup',
      phone: '+919800000603',
      role: 'rep',
    });
    expect(duplicate.status).toBe(409);

    // adminB is the only admin of company B.
    const lastAdmin = await call('post', `${BASE}/${idOf(adminB)}/deactivate`, adminB);
    expect(lastAdmin.status).toBe(409);
    expect(lastAdmin.body.code).toBe('LAST_ADMIN');

    const crossTenant = await call('patch', `${BASE}/${idOf(repA1)}`, adminB).send({ name: 'X' });
    expect(crossTenant.status).toBe(404);

    expect(await logsFor(companyAId)).toHaveLength(0);
    expect(await logsFor(companyBId)).toHaveLength(0);
  });

  it('rolls back the user creation when the audit write fails', async () => {
    const spy = jest.spyOn(AuditLogModel, 'create').mockImplementationOnce((() => {
      throw new Error('forced failure');
    }) as never);

    const res = await call('post', BASE, adminA).send({
      name: 'Ghost',
      phone: '+919876500002',
      role: 'rep',
    });
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.code).toBe('INTERNAL_SERVER_ERROR');

    const stored = await runWithTenant(companyAId, () =>
      UserModel.findOne({ phone: '+919876500002' }).lean().exec(),
    );
    expect(stored).toBeNull();
  });

  it('rolls back deactivation and token revocation when the audit write fails', async () => {
    await runWithTenant(companyAId, () =>
      RefreshTokenModel.create({
        userId: repA1._id,
        tokenHash: 'audit-rollback-token',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      }),
    );

    const spy = jest.spyOn(AuditLogModel, 'create').mockImplementationOnce((() => {
      throw new Error('forced failure');
    }) as never);

    const res = await call('post', `${BASE}/${idOf(repA1)}/deactivate`, adminA);
    spy.mockRestore();
    expect(res.status).toBe(500);

    const stored = await runWithTenant(companyAId, () => UserModel.findById(repA1._id).exec());
    expect(stored?.isActive).toBe(true);

    const token = await runWithTenant(companyAId, () =>
      RefreshTokenModel.findOne({ tokenHash: 'audit-rollback-token' }).lean().exec(),
    );
    expect(token?.revokedAt ?? null).toBeNull();
    expect(await logsFor(companyAId)).toHaveLength(0);
  });

  it('is tenant-scoped, takes companyId from context and throws without context', async () => {
    const res = await call('post', BASE, adminA).send({
      name: 'Scoped',
      phone: '+919876500003',
      role: 'rep',
    });
    expect(res.status).toBe(201);

    expect(await logsFor(companyAId)).toHaveLength(1);
    expect(await logsFor(companyBId)).toHaveLength(0);

    await runWithTenant(companyBId, () =>
      writeAuditLog({
        actorId: adminB._id,
        action: 'user.update',
        entity: 'User',
        entityId: adminB._id,
      }),
    );
    const bLogs = await logsFor(companyBId);
    expect(bLogs).toHaveLength(1);
    expect(String(bLogs[0]!.companyId)).toBe(companyBId);
    expect(await logsFor(companyAId)).toHaveLength(1);

    await expect(
      writeAuditLog({
        actorId: new mongoose.Types.ObjectId(),
        action: 'user.create',
        entity: 'User',
        entityId: new mongoose.Types.ObjectId(),
      }),
    ).rejects.toThrow(TenantContextError);
  });
});