import { describe, it, expect, beforeAll } from '@jest/globals';
import { runWithTenant } from '../src/db/tenant-context';
import { CompanyModel } from '../src/models/company.model';
import { LeadStatusModel } from '../src/models/lead-status.model';

describe('Mongoose 9: update pipelines and the tenant plugin', () => {
  beforeAll(async () => {
    await Promise.all([CompanyModel.syncIndexes(), LeadStatusModel.syncIndexes()]);
  });

  it('rejects update pipelines in tenant mode, so companyId cannot be reassigned', async () => {
    const companyA = await CompanyModel.create({ name: 'Pipeline A' });
    const companyB = await CompanyModel.create({ name: 'Pipeline B' });
    const companyAId = companyA._id.toString();

    await runWithTenant(companyAId, () => LeadStatusModel.create({ name: 'New', position: 0 }));

    // Mongoose 9 throws synchronously when an array is passed to updateOne(), so the call is
    // wrapped in an async function to turn the throw into a rejection.
    await expect(
      (async () =>
        runWithTenant(companyAId, () =>
          LeadStatusModel.updateOne({}, [{ $set: { companyId: companyB._id } }]).exec(),
        ))(),
    ).rejects.toThrow('updatePipeline');

    expect(await LeadStatusModel.collection.countDocuments({ companyId: companyA._id })).toBe(1);
    expect(await LeadStatusModel.collection.countDocuments({ companyId: companyB._id })).toBe(0);
  });
});