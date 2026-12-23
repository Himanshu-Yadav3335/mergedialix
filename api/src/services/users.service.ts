import mongoose, { Types, type ClientSession } from 'mongoose';
import type {
  CreateUserInput,
  ListUsersQuery,
  UpdateUserInput,
  UserListResponse,
  UserResponse,
} from '@mergedialix/shared';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../errors/app-error';
import { CompanyModel } from '../models/company.model';
import { RefreshTokenModel } from '../models/refresh-token.model';
import { UserModel, type UserDocument } from '../models/user.model';
import { writeAuditLog } from './audit-log.service';
import { getTeamUserIds, type ScopeAuth } from './role-scope.service';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

function userNotFound(): NotFoundError {
  return new NotFoundError('USER_NOT_FOUND', 'User not found');
}

function invalidManager(message: string): AppError {
  return new AppError(400, 'INVALID_MANAGER', message);
}

/** Malformed ids are treated as "not found" so nothing leaks about existence. */
function parseUserId(id: string): Types.ObjectId {
  if (!OBJECT_ID_REGEX.test(id)) {
    throw userNotFound();
  }
  return new Types.ObjectId(id);
}

function isDuplicateKeyError(
  error: unknown,
): error is { code: number; keyPattern?: Record<string, unknown>; message?: string } {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000
  );
}

/**
 * Turns Mongo duplicate-key errors into generic 409s. The email index is global,
 * so the message never says which company owns the email.
 */
function mapWriteError(error: unknown): unknown {
  if (isDuplicateKeyError(error)) {
    const mentionsEmail =
      (error.keyPattern !== undefined && 'email' in error.keyPattern) ||
      (typeof error.message === 'string' && error.message.includes('email_1'));
    return mentionsEmail
      ? new ConflictError('EMAIL_IN_USE', 'Email is already in use')
      : new ConflictError('PHONE_TAKEN', 'Phone number is already in use');
  }
  return error;
}

export function toUserResponse(user: UserDocument): UserResponse {
  return {
    id: user._id.toString(),
    companyId: user.companyId.toString(),
    name: user.name,
    phone: user.phone,
    ...(user.email ? { email: user.email } : {}),
    role: user.role,
    ...(user.managerId ? { managerId: user.managerId.toString() } : {}),
    isActive: user.isActive,
    ...(user.email && user.isActive && user.isSelected('passwordHash') ? {
      invitationStatus: user.passwordHash ? 'accepted' : !user.invitationExpiresAt ? 'ready'
        : user.invitationExpiresAt.getTime() > Date.now() ? 'pending' : 'expired',
      invitationExpiresAt: user.invitationExpiresAt?.toISOString(),
    } : {}),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export class UsersService {
  /**
   * Runs `fn` in a transaction that first writes the company document. Two admin
   * operations in the same company therefore conflict and one is retried, which
   * makes the "never the last admin" check race-free.
   */
  private async inCompanyTransaction<T>(
    companyId: string,
    fn: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    return mongoose.connection.transaction(async (session) => {
      await CompanyModel.updateOne(
        { _id: new Types.ObjectId(companyId) },
        { $set: { updatedAt: new Date() } },
        { session },
      ).exec();
      return fn(session);
    });
  }

  private async assertValidManager(
    managerId: string,
    session: ClientSession | null,
  ): Promise<void> {
    const manager = await UserModel.findOne({
      _id: new Types.ObjectId(managerId),
      role: 'manager',
      isActive: true,
    })
      .select('_id')
      .session(session)
      .lean()
      .exec();
    if (!manager) {
      throw invalidManager('managerId must reference an active manager in your company');
    }
  }

  private async assertAnotherActiveAdmin(
    excludeUserId: Types.ObjectId,
    session: ClientSession,
  ): Promise<void> {
    const others = await UserModel.countDocuments({
      role: 'admin',
      isActive: true,
      _id: { $ne: excludeUserId },
    })
      .session(session)
      .exec();
    if (others === 0) {
      throw new ConflictError('LAST_ADMIN', 'The company must keep at least one active admin');
    }
  }

  async list(auth: ScopeAuth, query: ListUsersQuery): Promise<UserListResponse> {
    if (auth.role === 'rep') {
      throw new ForbiddenError('INSUFFICIENT_ROLE', 'You do not have permission to perform this action');
    }

    const idCondition: Record<string, unknown> = {};
    if (auth.role === 'manager') {
      idCondition.$in = await getTeamUserIds(auth);
    }
    if (query.cursor) {
      idCondition.$gt = new Types.ObjectId(query.cursor);
    }

    const filter: Record<string, unknown> = {};
    if (Object.keys(idCondition).length > 0) {
      filter._id = idCondition;
    }
    if (query.role) {
      filter.role = query.role;
    }
    if (query.isActive !== undefined) {
      filter.isActive = query.isActive;
    }

    const rows = await UserModel.find(filter)
      .select(auth.role === 'admin' ? '+passwordHash' : '')
      .sort({ _id: 1 })
      .limit(query.limit + 1)
      .exec();

    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toUserResponse),
      nextCursor: rows.length > query.limit && last ? last._id.toString() : null,
    };
  }

  /** Creates the user and its audit entry in one transaction. */
  async create(auth: ScopeAuth, input: CreateUserInput): Promise<UserResponse> {
    if (input.managerId && input.role !== 'rep') {
      throw invalidManager('Only reps can have a manager');
    }

    try {
      return await mongoose.connection.transaction(async (session) => {
        if (input.managerId) {
          await this.assertValidManager(input.managerId, session);
        }

        const user = new UserModel({
          name: input.name,
          phone: input.phone,
          ...(input.email ? { email: input.email } : {}),
          role: input.role,
          ...(input.managerId ? { managerId: new Types.ObjectId(input.managerId) } : {}),
        });
        await user.save({ session });

        await writeAuditLog(
          { actorId: auth.userId, action: 'user.create', entity: 'User', entityId: user._id },
          session,
        );
        return toUserResponse(user);
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  async update(auth: ScopeAuth, id: string, input: UpdateUserInput): Promise<UserResponse> {
    const userId = parseUserId(id);

    try {
      return await this.inCompanyTransaction(auth.companyId, async (session) => {
        const user = await UserModel.findOne({ _id: userId }).select('+passwordHash').session(session).exec();
        if (!user) {
          throw userNotFound();
        }

        const nextRole = input.role ?? user.role;

        if (input.role && input.role !== user.role) {
          if (user.role === 'manager') {
            const reportCount = await UserModel.countDocuments({ managerId: user._id })
              .session(session)
              .exec();
            if (reportCount > 0) {
              throw new ConflictError(
                'MANAGER_HAS_REPORTS',
                'Reassign this manager\'s reports before changing their role',
              );
            }
          }
          if (user.role === 'admin' && user.isActive) {
            await this.assertAnotherActiveAdmin(user._id, session);
          }
        }

        if (typeof input.managerId === 'string') {
          if (nextRole !== 'rep') {
            throw invalidManager('Only reps can have a manager');
          }
          await this.assertValidManager(input.managerId, session);
        }

        if (input.name !== undefined) user.name = input.name;
        if (input.email !== undefined) user.email = input.email;
        if (input.phone !== undefined) user.phone = input.phone;
        if (input.role !== undefined) user.role = input.role;

        if (nextRole !== 'rep' || input.managerId === null) {
          if (user.managerId) {
            user.set('managerId', undefined);
          }
        } else if (typeof input.managerId === 'string') {
          user.managerId = new Types.ObjectId(input.managerId);
        }

        if (user.isModified(['email', 'phone', 'role'])) {
          user.set({ invitationHash: undefined, invitationExpiresAt: undefined, resetHash: undefined, resetExpiresAt: undefined });
        }

        // Audit only when something really changed (setting the same value is not a change).
        const changed = user.isModified();
        await user.save({ session });

        if (changed) {
          await writeAuditLog(
            { actorId: auth.userId, action: 'user.update', entity: 'User', entityId: user._id },
            session,
          );
        }
        return toUserResponse(user);
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  /**
   * Deactivates the user, revokes all their refresh tokens and writes the audit entry
   * in ONE transaction. Idempotent: an already inactive user returns 200 with no audit
   * entry. The access token dies immediately because authenticate re-checks isActive
   * on every request.
   */
  async deactivate(auth: ScopeAuth, id: string): Promise<UserResponse> {
    const userId = parseUserId(id);

    return this.inCompanyTransaction(auth.companyId, async (session) => {
      const user = await UserModel.findOne({ _id: userId }).session(session).exec();
      if (!user) {
        throw userNotFound();
      }
      if (!user.isActive) {
        return toUserResponse(user);
      }

      if (user.role === 'admin') {
        await this.assertAnotherActiveAdmin(user._id, session);
      }

      user.isActive = false;
      user.set({ resetHash: undefined, resetExpiresAt: undefined });
      user.set({ invitationHash: undefined, invitationExpiresAt: undefined });
      await user.save({ session });

      await RefreshTokenModel.updateMany(
        { userId: user._id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { session },
      ).exec();

      await writeAuditLog(
        { actorId: auth.userId, action: 'user.deactivate', entity: 'User', entityId: user._id },
        session,
      );

      return toUserResponse(user);
    });
  }
}

export const defaultUsersService = new UsersService();