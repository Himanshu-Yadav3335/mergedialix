import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import type { AcceptInvitationInput, InvitationResponse } from '@mergedialix/shared';
import { env } from '../config/env';
import { runWithTenant } from '../db/tenant-context';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors/app-error';
import { UserModel } from '../models/user.model';
import { invitationSender } from './invitation-email.service';
import { writeAuditLog } from './audit-log.service';
import type { ScopeAuth } from './role-scope.service';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const invalid = () => new ForbiddenError('INVALID_INVITATION',
  'Check the invited email or ask your admin for a new link.');

export async function issueInvitation(auth: ScopeAuth, id: string, email: string, sendEmail = false): Promise<InvitationResponse> {
  if (auth.role !== 'admin') throw new ForbiddenError('INSUFFICIENT_ROLE', 'Admin access required');
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError('USER_NOT_FOUND', 'User not found');

  // Check configuration before replacing a working invitation.
  const send = sendEmail ? invitationSender() : undefined;
  const invitation = await mongoose.connection.transaction(async session => {
    const user = await UserModel.findById(id).select('+passwordHash').session(session).exec();
    if (!user) throw new NotFoundError('USER_NOT_FOUND', 'User not found');
    if (!user.isActive || user.email !== email || user.passwordHash || user.id === auth.userId) {
      throw new ConflictError('INVITATION_UNAVAILABLE', 'Check the member’s current email and access status.');
    }
    const exp = Math.floor(Date.now() / 1000) + 86400;
    const token = jwt.sign({
      type: 'invitation', sub: user.id, companyId: auth.companyId, jti: randomUUID(), exp,
    }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256' });
    user.invitationHash = digest(token);
    user.invitationExpiresAt = new Date(exp * 1000);
    await user.save({ session });
    await writeAuditLog({
      actorId: auth.userId, action: 'user.invite', entity: 'User', entityId: user._id,
    }, session);
    return { token, expiresAt: user.invitationExpiresAt.toISOString() };
  });

  // A transaction may be retried. Send only after commit and retain the same link for manual sharing.
  if (!send) return invitation;
  const queued = await send(email, invitation.token);
  return { ...invitation, emailStatus: queued ? 'queued' : 'unconfirmed' };
}

export async function acceptInvitation({ token, email, password }: AcceptInvitationInput): Promise<void> {
  let claims: string | jwt.JwtPayload;
  try {
    claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw invalid();
  }
  if (typeof claims === 'string' || claims.type !== 'invitation' ||
      typeof claims.companyId !== 'string' || typeof claims.sub !== 'string' ||
      !Types.ObjectId.isValid(claims.companyId) || !Types.ObjectId.isValid(claims.sub)) {
    throw invalid();
  }
  const userId = claims.sub;
  await runWithTenant(claims.companyId, async () => {
    const filter = {
      _id: userId, isActive: true, email, passwordHash: { $exists: false }, invitationHash: digest(token),
    };
    if (!await UserModel.exists(filter)) throw invalid();
    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    // Check again at write time so concurrent submissions and replaced links cannot win twice.
    await mongoose.connection.transaction(async session => {
      const result = await UserModel.updateOne(
        { ...filter, invitationExpiresAt: { $gt: new Date() } },
        { $set: { passwordHash }, $unset: { invitationHash: 1, invitationExpiresAt: 1 } },
        { session },
      ).exec();
      if (!result.matchedCount) throw invalid();
      await writeAuditLog({
        actorId: userId, action: 'user.accept-invitation', entity: 'User', entityId: userId,
      }, session);
    });
  });
}
