import type { RequestHandler } from 'express';
import type { UserRole } from '@mergedialix/shared';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';

/**
 * Allows the request only if the verified role (req.auth, set by authenticate)
 * is one of `roles`. Fails closed: no auth context means 401, not "allowed".
 */
export function requireRole(...roles: UserRole[]): RequestHandler {
  if (roles.length === 0) {
    throw new Error('requireRole needs at least one role');
  }
  const allowed = new Set<UserRole>(roles);

  return (req, _res, next) => {
    const auth = req.auth;
    if (!auth) {
      next(new UnauthorizedError('MISSING_TOKEN', 'Authentication required'));
      return;
    }
    if (!allowed.has(auth.role)) {
      next(new ForbiddenError('INSUFFICIENT_ROLE', 'You do not have permission to perform this action'));
      return;
    }
    next();
  };
}
