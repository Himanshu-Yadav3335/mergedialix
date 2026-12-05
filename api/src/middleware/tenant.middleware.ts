import type { NextFunction, Request, Response } from 'express';
import { runWithTenant } from '../db/tenant-context';
import { TenantContextError } from '../errors/app-error';

/**
 * Wraps authenticated requests in AsyncLocalStorage tenant context strictly from
 * the verified JWT (`req.companyId`). Never reads companyId from body, query, or params.
 */
export function tenantMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const companyId = req.auth?.companyId ?? req.companyId;
  if (!companyId) {
    next(new TenantContextError('Verified tenant companyId is missing on request'));
    return;
  }

  runWithTenant(companyId, () => {
    next();
  });
}
