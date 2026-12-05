import { describe, it, expect, beforeAll, beforeEach } from '@jest/globals';
import mongoose from 'mongoose';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { runWithTenant, runWithoutTenant } from '../src/db/tenant-context';
import { TenantContextError } from '../src/errors/app-error';
import { CompanyModel } from '../src/models/company.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { LeadModel } from '../src/models/lead.model';
import { UserModel } from '../src/models/user.model';

describe('Tenant Plugin & Tenant Context Isolation', () => {
  let companyAId: string;
  let companyBId: string;
  let userAId: string;
  let userBId: string;
  let statusAId: string;
  let statusBId: string;

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      LeadStatusModel.syncIndexes(),
      LeadModel.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    const companyA = await CompanyModel.create({ name: 'Tenant Alpha', plan: 'starter' });
    const companyB = await CompanyModel.create({ name: 'Tenant Beta', plan: 'growth' });
    companyAId = companyA._id.toString();
    companyBId = companyB._id.toString();

    const userA = await runWithTenant(companyAId, () =>
      UserModel.create({
        name: 'Rep Alpha',
        phone: '+919800000001',
        role: 'rep',
      }),
    );
    const userB = await runWithTenant(companyBId, () =>
      UserModel.create({
        name: 'Rep Beta',
        phone: '+919800000002',
        role: 'rep',
      }),
    );

    const statusA = await runWithTenant(companyAId, () =>
      LeadStatusModel.create({ name: 'New', position: 0 }),
    );
    const statusB = await runWithTenant(companyBId, () =>
      LeadStatusModel.create({ name: 'New', position: 0 }),
    );

    userAId = userA._id.toString();
    userBId = userB._id.toString();
    statusAId = statusA._id.toString();
    statusBId = statusB._id.toString();
  });

  it('rejects invalid tenant context arguments', () => {
    expect(() => runWithTenant('', () => undefined)).toThrow(TenantContextError);
    expect(() => runWithTenant('not-an-object-id', () => undefined)).toThrow(TenantContextError);
    expect(() => runWithoutTenant('   ', () => undefined)).toThrow(TenantContextError);
  });

  it('throws TenantContextError on queries and writes without tenant context', async () => {
    await expect(LeadModel.find({})).rejects.toThrow(TenantContextError);
    await expect(LeadModel.findOne({})).rejects.toThrow(TenantContextError);
    await expect(LeadModel.countDocuments({})).rejects.toThrow(TenantContextError);
    await expect(LeadModel.distinct('phone', {})).rejects.toThrow(TenantContextError);
    await expect(LeadModel.updateOne({}, { $set: { name: 'X' } })).rejects.toThrow(TenantContextError);
    await expect(
      LeadModel.replaceOne({}, {
        ownerId: new mongoose.Types.ObjectId(userAId),
        statusId: new mongoose.Types.ObjectId(statusAId),
        name: 'Replaced',
        phone: '+919810000001',
        createdBy: new mongoose.Types.ObjectId(userAId),
      }),
    ).rejects.toThrow(TenantContextError);
    await expect(
      LeadModel.findOneAndReplace({}, {
        ownerId: new mongoose.Types.ObjectId(userAId),
        statusId: new mongoose.Types.ObjectId(statusAId),
        name: 'Replaced',
        phone: '+919810000001',
        createdBy: new mongoose.Types.ObjectId(userAId),
      }),
    ).rejects.toThrow(TenantContextError);
    await expect(LeadModel.bulkWrite([])).rejects.toThrow(TenantContextError);
    await expect(LeadModel.deleteOne({})).rejects.toThrow(TenantContextError);
    await expect(LeadModel.aggregate([{ $match: {} }])).rejects.toThrow(TenantContextError);
    await expect(
      LeadModel.create({
        companyId: new mongoose.Types.ObjectId(companyAId),
        ownerId: new mongoose.Types.ObjectId(userAId),
        statusId: new mongoose.Types.ObjectId(statusAId),
        name: 'Lead Missing Context',
        phone: '+919810000001',
        createdBy: new mongoose.Types.ObjectId(userAId),
      }),
    ).rejects.toThrow(TenantContextError);
    await expect(
      LeadStatusModel.insertMany([{ name: 'Contacted', position: 1 }]),
    ).rejects.toThrow(TenantContextError);
  });

  it('auto-populates companyId on create/insertMany and rejects mismatched tenant writes', async () => {
    const leadA = await runWithTenant(companyAId, () =>
      LeadModel.create({
        ownerId: new mongoose.Types.ObjectId(userAId),
        statusId: new mongoose.Types.ObjectId(statusAId),
        name: 'Auto Company Lead',
        phone: '+919810000002',
        createdBy: new mongoose.Types.ObjectId(userAId),
      }),
    );
    expect(leadA.companyId.toString()).toBe(companyAId);

    const inserted = await runWithTenant(companyAId, () =>
      LeadStatusModel.insertMany([
        { name: 'Qualified', position: 1 },
        { name: 'Won', position: 2 },
      ]),
    );
    expect(inserted).toHaveLength(2);
    expect(inserted.every((doc) => doc.companyId.toString() === companyAId)).toBe(true);

    await expect(
      runWithTenant(companyAId, () =>
        LeadModel.create({
          companyId: new mongoose.Types.ObjectId(companyBId),
          ownerId: new mongoose.Types.ObjectId(userAId),
          statusId: new mongoose.Types.ObjectId(statusAId),
          name: 'Spoofed Lead',
          phone: '+919810000003',
          createdBy: new mongoose.Types.ObjectId(userAId),
        }),
      ),
    ).rejects.toThrow(TenantContextError);

    await expect(
      runWithTenant(companyAId, () =>
        LeadStatusModel.insertMany([
          { companyId: new mongoose.Types.ObjectId(companyBId), name: 'Bad', position: 9 },
        ]),
      ),
    ).rejects.toThrow(TenantContextError);
  });

  it('isolates reads, aggregations, updates, and deletes across tenants', async () => {
    const leadA = await runWithTenant(companyAId, () =>
      LeadModel.create({
        ownerId: new mongoose.Types.ObjectId(userAId),
        statusId: new mongoose.Types.ObjectId(statusAId),
        name: 'Alpha Lead',
        phone: '+919810000010',
        createdBy: new mongoose.Types.ObjectId(userAId),
      }),
    );

    const leadB = await runWithTenant(companyBId, () =>
      LeadModel.create({
        ownerId: new mongoose.Types.ObjectId(userBId),
        statusId: new mongoose.Types.ObjectId(statusBId),
        name: 'Beta Lead',
        phone: '+919810000020',
        createdBy: new mongoose.Types.ObjectId(userBId),
      }),
    );

    // Company A only sees Company A leads even when spoofing companyId in filter
    const leadsVisibleToA = await runWithTenant(companyAId, () =>
      LeadModel.find({ companyId: companyBId }).lean().exec(),
    );
    expect(leadsVisibleToA).toHaveLength(1);
    expect(leadsVisibleToA[0]?._id.toString()).toBe(leadA._id.toString());

    const countVisibleToA = await runWithTenant(companyAId, () =>
      LeadModel.countDocuments({}).exec(),
    );
    expect(countVisibleToA).toBe(1);

    const aggVisibleToA = await runWithTenant(companyAId, () =>
      LeadModel.aggregate([{ $match: {} }]).exec(),
    );
    expect(aggVisibleToA).toHaveLength(1);
    expect(String(aggVisibleToA[0]?._id)).toBe(leadA._id.toString());

    // Company A cannot update or delete Company B lead
    const updateRes = await runWithTenant(companyAId, () =>
      LeadModel.updateMany({ _id: leadB._id }, { $set: { name: 'Tampered' } }).exec(),
    );
    expect(updateRes.matchedCount).toBe(0);

    const deleteRes = await runWithTenant(companyAId, () =>
      LeadModel.deleteOne({ _id: leadB._id }).exec(),
    );
    expect(deleteRes.deletedCount).toBe(0);

    // Reassigning companyId in update payload throws
    await expect(
      runWithTenant(companyAId, () =>
        LeadModel.updateOne(
          { _id: leadA._id },
          { $set: { companyId: new mongoose.Types.ObjectId(companyBId) } },
        ).exec(),
      ),
    ).rejects.toThrow(TenantContextError);

    // System context can inspect across tenants
    const allLeads = await runWithoutTenant('test-cross-tenant-verify', () =>
      LeadModel.find({}).lean().exec(),
    );
    expect(allLeads).toHaveLength(2);
    const betaReloaded = allLeads.find((l) => l._id.toString() === leadB._id.toString());
    expect(betaReloaded?.name).toBe('Beta Lead');
  });

  it('enforces tenant isolation on replaceOne, findOneAndReplace, and blocks bulkWrite in tenant mode', async () => {
    const leadA = await runWithTenant(companyAId, () =>
      LeadModel.create({
        ownerId: new mongoose.Types.ObjectId(userAId),
        statusId: new mongoose.Types.ObjectId(statusAId),
        name: 'Alpha Original',
        phone: '+919810000030',
        createdBy: new mongoose.Types.ObjectId(userAId),
      }),
    );

    const leadB = await runWithTenant(companyBId, () =>
      LeadModel.create({
        ownerId: new mongoose.Types.ObjectId(userBId),
        statusId: new mongoose.Types.ObjectId(statusBId),
        name: 'Beta Original',
        phone: '+919810000040',
        createdBy: new mongoose.Types.ObjectId(userBId),
      }),
    );

    // replaceOne cannot touch Company B's document
    const crossReplace = await runWithTenant(companyAId, () =>
      LeadModel.replaceOne(
        { _id: leadB._id },
        {
          ownerId: new mongoose.Types.ObjectId(userAId),
          statusId: new mongoose.Types.ObjectId(statusAId),
          name: 'Hacked Beta',
          phone: '+919810000040',
          createdBy: new mongoose.Types.ObjectId(userAId),
        },
      ).exec(),
    );
    expect(crossReplace.matchedCount).toBe(0);

    // replaceOne without companyId keeps active tenant's companyId
    const ownReplace = await runWithTenant(companyAId, () =>
      LeadModel.replaceOne(
        { _id: leadA._id },
        {
          ownerId: new mongoose.Types.ObjectId(userAId),
          statusId: new mongoose.Types.ObjectId(statusAId),
          name: 'Alpha Replaced',
          phone: '+919810000030',
          createdBy: new mongoose.Types.ObjectId(userAId),
        },
      ).exec(),
    );
    expect(ownReplace.matchedCount).toBe(1);

    const reloadedA = await runWithTenant(companyAId, () =>
      LeadModel.findById(leadA._id).lean().exec(),
    );
    expect(reloadedA?.name).toBe('Alpha Replaced');
    expect(reloadedA?.companyId.toString()).toBe(companyAId);

    // findOneAndReplace without companyId keeps active tenant's companyId and cannot touch Company B
    const crossFindReplace = await runWithTenant(companyAId, () =>
      LeadModel.findOneAndReplace(
        { _id: leadB._id },
        {
          ownerId: new mongoose.Types.ObjectId(userAId),
          statusId: new mongoose.Types.ObjectId(statusAId),
          name: 'Hacked Beta 2',
          phone: '+919810000040',
          createdBy: new mongoose.Types.ObjectId(userAId),
        },
      ).exec(),
    );
    expect(crossFindReplace).toBeNull();

    const ownFindReplace = await runWithTenant(companyAId, () =>
      LeadModel.findOneAndReplace(
        { _id: leadA._id },
        {
          ownerId: new mongoose.Types.ObjectId(userAId),
          statusId: new mongoose.Types.ObjectId(statusAId),
          name: 'Alpha Replaced 2',
          phone: '+919810000030',
          createdBy: new mongoose.Types.ObjectId(userAId),
        },
        { returnDocument: 'after' },
      ).exec(),
    );
    expect(ownFindReplace?.name).toBe('Alpha Replaced 2');
    expect(ownFindReplace?.companyId.toString()).toBe(companyAId);

    // bulkWrite is blocked in tenant mode, allowed in system mode
    await expect(
      runWithTenant(companyAId, () => LeadModel.bulkWrite([])),
    ).rejects.toThrow(TenantContextError);

    await expect(
      runWithoutTenant('test-bulk-write', () => LeadModel.bulkWrite([])),
    ).resolves.toBeDefined();
  });
});

describe('runWithoutTenant usage guard', () => {
  it('appears only in tenant-context.ts (definition) and auth.service.ts (usage)', () => {
    const srcDir = path.resolve(__dirname, '../src');
    const scriptsDir = path.resolve(__dirname, '../scripts');

    function collectTs(dir: string): string[] {
      if (!fs.existsSync(dir)) return [];
      const result: string[] = [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          result.push(...collectTs(full));
        } else if (entry.name.endsWith('.ts')) {
          result.push(full);
        }
      }
      return result;
    }

    const files = [...collectTs(srcDir), ...collectTs(scriptsDir)];
    const ALLOWED = new Set([
      path.resolve(srcDir, 'db', 'tenant-context.ts'),
      path.resolve(srcDir, 'services', 'auth.service.ts'),
    ]);

    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      if (content.includes('runWithoutTenant')) {
        if (!ALLOWED.has(path.resolve(file))) {
          offenders.push(file);
        }
      }
    }

    expect(offenders).toHaveLength(0);
    if (offenders.length > 0) {
      throw new Error(`runWithoutTenant found in unexpected files:\n${offenders.join('\n')}`);
    }
  });
});
