import { Schema, Types, type Query } from 'mongoose';
import { TenantContextError, requireTenantId } from '../db/tenant-context.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertMatchesTenantId(value: unknown, tenantId: Types.ObjectId, context: string): void {
  if (value === undefined) {
    return;
  }
  const normalized =
    value instanceof Types.ObjectId
      ? value.toHexString()
      : typeof value === 'string'
        ? value
        : undefined;

  if (!normalized || normalized !== tenantId.toHexString()) {
    throw new TenantContextError(`Cross-tenant ${context} is forbidden`);
  }
}

function assertUpdateHasNoCrossTenantCompanyId(
  update: unknown,
  tenantId: Types.ObjectId,
): void {
  if (!isRecord(update)) {
    return;
  }

  assertMatchesTenantId(update.companyId, tenantId, 'update');

  if (isRecord(update.$set)) {
    assertMatchesTenantId(update.$set.companyId, tenantId, '$set');
  }
  if (isRecord(update.$setOnInsert)) {
    assertMatchesTenantId(update.$setOnInsert.companyId, tenantId, '$setOnInsert');
  }
}

function applyTenantQueryFilter(this: Query<unknown, unknown>): void {
  const tenantId = requireTenantId();
  const filter = this.getFilter();

  if (isRecord(filter) && 'companyId' in filter) {
    assertMatchesTenantId(filter.companyId, tenantId, 'query filter');
  }

  this.where({ companyId: tenantId });

  const update = this.getUpdate();
  if (update) {
    assertUpdateHasNoCrossTenantUpdate(update, tenantId);
  }
}

function assertUpdateHasNoCrossTenantUpdate(
  update: unknown,
  tenantId: Types.ObjectId,
): void {
  if (Array.isArray(update)) {
    throw new TenantContextError('Aggregation pipeline updates are not permitted on tenant models');
  }
  assertUpdateHasNoCrossTenantCompanyId(update, tenantId);
}

export function tenantPlugin(schema: Schema): void {
  if (!schema.path('companyId')) {
    schema.add({
      companyId: {
        type: Schema.Types.ObjectId,
        ref: 'Company',
        required: true,
        index: true,
        immutable: true,
      },
    });
  }

  // Document validation / save
  schema.pre('validate', function () {
    const tenantId = requireTenantId();
    const existing = this.get('companyId') as unknown;
    if (existing !== undefined && existing !== null) {
      assertMatchesTenantId(existing, tenantId, 'document write');
    }
    this.set('companyId', tenantId);
  });

  // Bulk insert
  schema.pre('insertMany', function (next, docs) {
    try {
      const tenantId = requireTenantId();
      if (Array.isArray(docs)) {
        for (const doc of docs) {
          if (!isRecord(doc)) {
            continue;
          }
          if (doc.companyId !== undefined && doc.companyId !== null) {
            assertMatchesTenantId(doc.companyId, tenantId, 'insertMany');
          }
          doc.companyId = tenantId;
        }
      }
      next();
    } catch (err) {
      next(err instanceof Error ? err : new Error('Tenant validation failed on insertMany'));
    }
  });

  // Query hooks
  schema.pre('find', applyTenantQueryFilter);
  schema.pre('findOne', applyTenantQueryFilter);
  schema.pre('findOneAndUpdate', applyTenantQueryFilter);
  schema.pre('findOneAndDelete', applyTenantQueryFilter);
  schema.pre('findOneAndReplace', applyTenantQueryFilter);
  schema.pre('updateOne', applyTenantQueryFilter);
  schema.pre('updateMany', applyTenantQueryFilter);
  schema.pre('deleteOne', applyTenantQueryFilter);
  schema.pre('deleteMany', applyTenantQueryFilter);
  schema.pre('replaceOne', applyTenantQueryFilter);
  schema.pre('countDocuments', applyTenantQueryFilter);
  schema.pre('distinct', applyTenantQueryFilter);

  // Block estimatedDocumentCount because MongoDB ignores query filters on it
  schema.pre('estimatedDocumentCount', function () {
    throw new TenantContextError(
      'estimatedDocumentCount is disabled on tenant-scoped models; use countDocuments instead',
    );
  });

  // Aggregate hook
  schema.pre('aggregate', function () {
    const tenantId = requireTenantId();
    this.pipeline().unshift({ $match: { companyId: tenantId } });
  });
}