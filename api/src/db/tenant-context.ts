import { AsyncLocalStorage } from 'node:async_hooks';
import { Types } from 'mongoose';
import { TenantContextError } from '../errors/app-error';

export type TenantContextStore =
  | {
      mode: 'tenant';
      companyId: string;
    }
  | {
      mode: 'system';
      reason: string;
    };

const tenantStorage = new AsyncLocalStorage<TenantContextStore>();

export function runWithTenant<T>(companyId: string, fn: () => T): T {
  if (!companyId || !Types.ObjectId.isValid(companyId)) {
    throw new TenantContextError('Invalid or missing companyId for tenant context');
  }
  return tenantStorage.run({ mode: 'tenant', companyId }, fn);
}

/**
 * Explicitly enters a system-level (non-tenant) execution scope.
 * Must ONLY be used at pre-authentication boundaries (login, OTP request/verify, refresh, logout)
 * before a verified JWT exists.
 */
export function runWithoutTenant<T>(reason: string, fn: () => T): T {
  if (!reason.trim()) {
    throw new TenantContextError('A reason is required for system context');
  }
  return tenantStorage.run({ mode: 'system', reason }, fn);
}

export function getTenantContext(): TenantContextStore | undefined {
  return tenantStorage.getStore();
}

export function getTenantCompanyId(): string | undefined {
  const store = tenantStorage.getStore();
  return store?.mode === 'tenant' ? store.companyId : undefined;
}

export function requireTenantCompanyId(): string {
  const companyId = getTenantCompanyId();
  if (!companyId) {
    throw new TenantContextError('Tenant context is required for this operation');
  }
  return companyId;
}
