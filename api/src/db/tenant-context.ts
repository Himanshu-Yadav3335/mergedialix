import { AsyncLocalStorage } from 'node:async_hooks';
import { Types } from 'mongoose';

export class TenantContextError extends Error {
  public readonly code = 'TENANT_CONTEXT_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'TenantContextError';
  }
}

interface TenantStore {
  companyId: Types.ObjectId;
}

const tenantStorage = new AsyncLocalStorage<TenantStore>();

export function runWithTenant<T>(
  companyId: Types.ObjectId | string,
  fn: () => Promise<T> | T,
): Promise<T> | T {
  const objectId =
    companyId instanceof Types.ObjectId ? companyId : new Types.ObjectId(companyId);
  return tenantStorage.run({ companyId: objectId }, fn);
}

export function getOptionalTenantId(): Types.ObjectId | undefined {
  return tenantStorage.getStore()?.companyId;
}

export function requireTenantId(): Types.ObjectId {
  const tenantId = getOptionalTenantId();
  if (!tenantId) {
    throw new TenantContextError(
      'Database operation attempted without an active tenant context',
    );
  }
  return tenantId;
}