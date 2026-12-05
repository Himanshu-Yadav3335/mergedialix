import {
  Model,
  Schema,
  Types,
  type Aggregate,
  type HydratedDocument,
  type Query,
  type UpdateQuery,
} from 'mongoose';
import { getTenantContext } from '../db/tenant-context';
import { TenantContextError } from '../errors/app-error';

const QUERY_HOOKS = [
  'find',
  'findOne',
  'findOneAndUpdate',
  'findOneAndDelete',
  'findOneAndReplace',
  'replaceOne',
  'updateOne',
  'updateMany',
  'deleteOne',
  'deleteMany',
  'countDocuments',
  'distinct',
] as const;

function enforceTenantOnUpdatePayload(
  update: UpdateQuery<unknown> | null | undefined,
  tenantObjectId: Types.ObjectId,
  isReplace = false,
): void {
  if (!update || typeof update !== 'object' || Array.isArray(update)) {
    return;
  }

  const record = update as Record<string, unknown>;
  if ('companyId' in record && record.companyId) {
    if (String(record.companyId) !== tenantObjectId.toString()) {
      throw new TenantContextError('Cannot reassign companyId across tenants');
    }
  } else if (isReplace) {
    record.companyId = tenantObjectId;
  }

  const $set = record.$set as Record<string, unknown> | undefined;
  if ($set && typeof $set === 'object' && 'companyId' in $set && $set.companyId) {
    if (String($set.companyId) !== tenantObjectId.toString()) {
      throw new TenantContextError('Cannot reassign companyId across tenants');
    }
  }
}

export function tenantPlugin(schema: Schema): void {
  if (!schema.path('companyId')) {
    schema.add({
      companyId: {
        type: Schema.Types.ObjectId,
        ref: 'Company',
        required: true,
        index: true,
      },
    });
  }

  schema.pre('validate', function onDocumentValidate(this: HydratedDocument<Record<string, unknown>>) {
    const ctx = getTenantContext();
    if (!ctx) {
      throw new TenantContextError('Tenant context is required before saving or validating documents');
    }

    if (ctx.mode === 'system') {
      return;
    }

    const tenantObjectId = new Types.ObjectId(ctx.companyId);
    if (!this.companyId) {
      this.companyId = tenantObjectId;
      return;
    }

    if (String(this.companyId) !== tenantObjectId.toString()) {
      throw new TenantContextError('Document companyId does not match active tenant context');
    }
  });

  schema.pre('insertMany', function onInsertMany(next, docs: unknown) {
    try {
      const ctx = getTenantContext();
      if (!ctx) {
        throw new TenantContextError('Tenant context is required for insertMany');
      }
      if (ctx.mode === 'system') {
        next();
        return;
      }

      const docList = Array.isArray(docs) ? docs : [docs];
      const tenantObjectId = new Types.ObjectId(ctx.companyId);
      for (const item of docList) {
        if (!item || typeof item !== 'object') {
          continue;
        }
        const doc = item as Record<string, unknown>;
        if (!doc.companyId) {
          doc.companyId = tenantObjectId;
        } else if (String(doc.companyId) !== tenantObjectId.toString()) {
          throw new TenantContextError('Bulk insert contains document from another tenant');
        }
      }
      next();
    } catch (error) {
      next(error as Error);
    }
  });

  for (const hook of QUERY_HOOKS) {
    schema.pre(hook, function onTenantQuery(this: Query<unknown, unknown>) {
      const ctx = getTenantContext();
      if (!ctx) {
        throw new TenantContextError(`Tenant context is required for ${hook} query`);
      }

      if (ctx.mode === 'system') {
        return;
      }

      const tenantObjectId = new Types.ObjectId(ctx.companyId);
      const currentFilter = this.getFilter();
      this.setQuery({
        ...currentFilter,
        companyId: tenantObjectId,
      });

      const update = this.getUpdate() as UpdateQuery<unknown> | null | undefined;
      const isReplace = hook === 'replaceOne' || hook === 'findOneAndReplace';
      enforceTenantOnUpdatePayload(update, tenantObjectId, isReplace);
    });
  }

  // Mongoose 8 does not provide a schema.pre('bulkWrite') hook for sub-operations,
  // so block bulkWrite in tenant mode and allow it only in explicit system mode.
  schema.statics.bulkWrite = async function guardedBulkWrite(
    this: Model<unknown>,
    ...args: Parameters<typeof Model.bulkWrite>
  ) {
    const ctx = getTenantContext();
    if (!ctx || ctx.mode !== 'system') {
      throw new TenantContextError('bulkWrite is only permitted in system context');
    }
    return Model.bulkWrite.apply(this, args);
  };

  schema.pre('aggregate', function onTenantAggregate(this: Aggregate<unknown[]>) {
    const ctx = getTenantContext();
    if (!ctx) {
      throw new TenantContextError('Tenant context is required for aggregate query');
    }

    if (ctx.mode === 'system') {
      return;
    }

    const tenantObjectId = new Types.ObjectId(ctx.companyId);
    this.pipeline().unshift({
      $match: { companyId: tenantObjectId },
    });
  });
}
