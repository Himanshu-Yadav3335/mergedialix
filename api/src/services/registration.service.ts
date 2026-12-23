import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import type { RegistrationInput, CompleteRegistrationInput } from '@mergedialix/shared';
import { env } from '../config/env';
import { runWithTenant } from '../db/tenant-context';
import { ConflictError, ForbiddenError } from '../errors/app-error';
import { CompanyModel } from '../models/company.model';
import { RegistrationModel } from '../models/registration.model';
import { LeadStatusModel } from '../models/lead-status.model';
import { UserModel } from '../models/user.model';
import { logError } from '../utils/logger';
import { writeAuditLog } from './audit-log.service';
import { DEFAULT_LEAD_STATUSES } from './seed.service';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const invalid = () => new ForbiddenError('INVALID_REGISTRATION', 'This link is invalid, expired or already used.');

export async function startRegistration(input: RegistrationInput, send: (email: string, token: string) => Promise<boolean>) {
  const companyId = new Types.ObjectId().toString();
  const exp = Math.floor(Date.now() / 1000) + 30 * 60;
  const token = jwt.sign({ type: 'registration', companyId, jti: randomUUID(), exp },
    env.JWT_ACCESS_SECRET, { algorithm: 'HS256' });

  await runWithTenant(companyId, () => RegistrationModel.create({
    ...input, tokenHash: digest(token), expiresAt: new Date(exp * 1000),
  }));
  if (!await send(input.email, token)) logError('registration_email_unconfirmed');
}

function verifyLink(token: string): string {
  let claims: string | jwt.JwtPayload;
  try {
    claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw invalid();
  }
  if (typeof claims === 'string' || claims.type !== 'registration' ||
      typeof claims.companyId !== 'string' || !Types.ObjectId.isValid(claims.companyId)) throw invalid();
  return claims.companyId;
}

function pending(token: string) {
  return { tokenHash: digest(token), expiresAt: { $gt: new Date() } };
}

export async function reviewRegistration(token: string): Promise<RegistrationInput> {
  return runWithTenant(verifyLink(token), async () => {
    const request = await RegistrationModel.findOne(pending(token)).lean().exec();
    if (!request) throw invalid();
    const { companyName, name, email, phone } = request;
    return { companyName, name, email, phone };
  });
}

export async function createWorkspace({ token, password }: CompleteRegistrationInput) {
  const companyId = verifyLink(token);
  return runWithTenant(companyId, async () => {
    if (!await RegistrationModel.exists(pending(token))) throw invalid();
    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    try {
      return await mongoose.connection.transaction(async session => {
        // Consume the link in the same transaction as the new workspace.
        const request = await RegistrationModel.findOneAndDelete(pending(token)).session(session).exec();
        if (!request) throw invalid();
        const { companyName, name, phone, email } = request;
        await new CompanyModel({ _id: companyId, name: companyName, plan: 'free' }).save({ session });
        const admin = await new UserModel({ name, phone, email, passwordHash, role: 'admin' }).save({ session });
        await LeadStatusModel.create(
          DEFAULT_LEAD_STATUSES.map((name, position) => ({ name, position })),
          { session, ordered: true },
        );
        await writeAuditLog({
          actorId: admin._id, action: 'company.register', entity: 'Company', entityId: companyId,
        }, session);
        return admin;
      });
    } catch (error) {
      if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
        throw new ConflictError('REGISTRATION_CONFLICT', 'An account already uses this email. Sign in instead.');
      }
      throw error;
    }
  });
}
