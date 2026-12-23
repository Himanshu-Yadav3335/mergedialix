import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { userRoleSchema, type UserRole } from '@mergedialix/shared';
import { env } from '../config/env';
import { runWithTenant } from '../db/tenant-context';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';
import { UserModel } from '../models/user.model';

interface AccessTokenPayload {
  sub?: unknown;
  companyId?: unknown;
  role?: unknown;
  type?: unknown;
  sessionVersion?: unknown;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('MISSING_TOKEN', 'Authorization bearer token is required');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('MISSING_TOKEN', 'Authorization bearer token is required');
    }

    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
      }) as AccessTokenPayload;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedError('TOKEN_EXPIRED', 'Access token has expired');
      }
      throw new UnauthorizedError('INVALID_TOKEN', 'Invalid access token');
    }

    if (
      decoded.type !== 'access' ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.companyId !== 'string' ||
      !Types.ObjectId.isValid(decoded.sub) ||
      !Types.ObjectId.isValid(decoded.companyId)
    ) {
      throw new UnauthorizedError('INVALID_TOKEN', 'Malformed access token claims');
    }

    const parsedRole = userRoleSchema.safeParse(decoded.role);
    if (!parsedRole.success) {
      throw new UnauthorizedError('INVALID_TOKEN', 'Invalid role claim in access token');
    }

    const userId = decoded.sub;
    const companyId = decoded.companyId;

    // AUTH-4: Verify user is still active in their company on every authenticated request
    const user = await runWithTenant(companyId, () =>
      UserModel.findOne({ _id: userId }).select('_id companyId role isActive sessionVersion').lean().exec(),
    );

    if (!user) {
      throw new UnauthorizedError('INVALID_TOKEN', 'User account not found');
    }

    // Tokens issued before session versioning belong to version zero.
    if ((decoded.sessionVersion ?? 0) !== (user.sessionVersion ?? 0)) {
      throw new UnauthorizedError('SESSION_EXPIRED', 'Sign in again to continue');
    }

    if (!user.isActive) {
      throw new ForbiddenError('ACCOUNT_DEACTIVATED', 'User account has been deactivated');
    }

    const resolvedRole: UserRole = user.role;
    const resolvedCompanyId = user.companyId.toString();
    const resolvedUserId = user._id.toString();

    req.userId = resolvedUserId;
    req.companyId = resolvedCompanyId;
    req.role = resolvedRole;
    req.auth = {
      userId: resolvedUserId,
      companyId: resolvedCompanyId,
      role: resolvedRole,
    };

    next();
  } catch (error) {
    next(error);
  }
}
