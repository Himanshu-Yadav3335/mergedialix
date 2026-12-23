import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import type { ResetPasswordInput } from '@mergedialix/shared';
import { env } from '../config/env';
import { runWithTenant } from '../db/tenant-context';
import { ForbiddenError } from '../errors/app-error';
import { RefreshTokenModel } from '../models/refresh-token.model';
import { UserModel, type UserDocument } from '../models/user.model';
import { logError } from '../utils/logger';
import { writeAuditLog } from './audit-log.service';
import { accountSender } from './invitation-email.service';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const invalid = () => new ForbiddenError('INVALID_PASSWORD_RESET',
  'This link has expired or is invalid. Request a new password reset email.');

export async function sendPasswordReset(user: UserDocument, email: string) {
  const send = accountSender('reset-password');
  const companyId = user.companyId.toString();
  const exp = Math.floor(Date.now() / 1000) + 30 * 60;
  const token = jwt.sign({
    type: 'password-reset', sub: user._id.toString(), companyId, jti: randomUUID(), exp,
  }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256' });

  const result = await UserModel.updateOne(
    { _id: user._id, isActive: true, email, passwordHash: user.passwordHash },
    { $set: { resetHash: digest(token), resetExpiresAt: new Date(exp * 1000) } },
  ).exec();
  if (result.matchedCount && !await send(email, token)) logError('password_reset_email_unconfirmed');
}

export async function resetPassword({ token, password }: ResetPasswordInput) {
  let claims: string | jwt.JwtPayload;
  try {
    claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw invalid();
  }
  if (typeof claims === 'string' || claims.type !== 'password-reset' ||
      typeof claims.companyId !== 'string' || typeof claims.sub !== 'string' ||
      !Types.ObjectId.isValid(claims.companyId) || !Types.ObjectId.isValid(claims.sub)) throw invalid();

  const userId = claims.sub;
  await runWithTenant(claims.companyId, async () => {
    const filter = { _id: userId, isActive: true, resetHash: digest(token) };
    if (!await UserModel.exists(filter)) throw invalid();
    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    await mongoose.connection.transaction(async session => {
      const result = await UserModel.updateOne(
        { ...filter, resetExpiresAt: { $gt: new Date() } },
        {
          $set: { passwordHash },
          $inc: { sessionVersion: 1 },
          $unset: { resetHash: 1, resetExpiresAt: 1 },
        },
        { session },
      ).exec();
      if (!result.matchedCount) throw invalid();
      await RefreshTokenModel.updateMany(
        { userId, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session },
      ).exec();
      await writeAuditLog({ actorId: userId, action: 'user.password-reset', entity: 'User', entityId: userId }, session);
    });
  });
}
