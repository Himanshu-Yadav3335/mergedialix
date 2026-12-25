import mongoose, { Types, type ClientSession } from 'mongoose';
import { createLeadSchema, type ImportLeadsInput, type ImportResult } from '@mergedialix/shared';
import type {
  AssignLeadInput,
  CreateLeadInput,
  LeadListResponse,
  LeadResponse,
  ListLeadsQuery,
  UpdateLeadInput,
} from '@mergedialix/shared';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../errors/app-error';
import { CallModel } from '../models/call.model';
import { LeadModel, type LeadDocument } from '../models/lead.model';
import { LeadNoteModel } from '../models/lead-note.model';
import { TaskModel } from '../models/task.model';
import { LeadStatusModel } from '../models/lead-status.model';
import { UserModel } from '../models/user.model';
import { assignmentPool, nextRep, prepareRotation } from './round-robin.service';
import { writeAuditLog } from './audit-log.service';
import { buildOwnerScopeFilter, canAccessOwner, type ScopeAuth } from './role-scope.service';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

function leadNotFound(): NotFoundError {
  return new NotFoundError('LEAD_NOT_FOUND', 'Lead not found');
}

function invalidOwner(): AppError {
  return new AppError(400, 'INVALID_OWNER', 'ownerId must reference an active user in your company');
}

function invalidStatus(): AppError {
  return new AppError(400, 'INVALID_STATUS', 'statusId must reference a lead status in your company');
}

function ownerNotAllowed(): ForbiddenError {
  return new ForbiddenError('OWNER_NOT_ALLOWED', 'You cannot give a lead to that user');
}

/** Malformed ids are treated as "not found" so nothing leaks about existence. */
function parseLeadId(id: string): Types.ObjectId {
  if (!OBJECT_ID_REGEX.test(id)) {
    throw leadNotFound();
  }
  return new Types.ObjectId(id);
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000
  );
}

/** The only unique index on leads is {companyId, phone}. */
function mapWriteError(error: unknown): unknown {
  if (isDuplicateKeyError(error)) {
    return new ConflictError('PHONE_TAKEN', 'A lead with this phone number already exists');
  }
  return error;
}

function andFilter(conditions: Array<Record<string, unknown>>): Record<string, unknown> {
  const nonEmpty = conditions.filter((condition) => Object.keys(condition).length > 0);
  return nonEmpty.length > 0 ? { $and: nonEmpty } : {};
}

type NullableLeadField = 'altPhone' | 'email' | 'source';

/** undefined: leave as is. null: clear the field. string: set it. */
function applyNullable(
  lead: LeadDocument,
  field: NullableLeadField,
  value: string | null | undefined,
): void {
  if (value === undefined) {
    return;
  }
  if (value === null) {
    if (lead.get(field)) {
      lead.set(field, undefined);
    }
    return;
  }
  lead.set(field, value);
}

export function toLeadResponse(lead: LeadDocument): LeadResponse {
  // createdAt/updatedAt come from `timestamps: true`; read via get() to stay type-safe.
  const createdAt = lead.get('createdAt') as Date;
  const updatedAt = lead.get('updatedAt') as Date;
  return {
    id: lead._id.toString(),
    companyId: lead.companyId.toString(),
    ownerId: lead.ownerId.toString(),
    statusId: lead.statusId.toString(),
    name: lead.name,
    phone: lead.phone,
    ...(lead.altPhone ? { altPhone: lead.altPhone } : {}),
    ...(lead.email ? { email: lead.email } : {}),
    ...(lead.source ? { source: lead.source } : {}),
    tags: [...lead.tags],
    createdBy: lead.createdBy.toString(),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export class LeadsService {
  /** The lead, only if the caller may see it. Otherwise 404 (no existence leak). */
  private async findScopedLead(
    auth: ScopeAuth,
    id: string,
    session: ClientSession | null,
  ): Promise<LeadDocument> {
    const leadId = parseLeadId(id);
    const scope = await buildOwnerScopeFilter(auth, 'ownerId');
    const lead = await LeadModel.findOne(andFilter([{ _id: leadId }, scope]))
      .session(session)
      .exec();
    if (!lead) {
      throw leadNotFound();
    }
    return lead;
  }

  /** Role rule for who may own a lead, then the "active user in this company" rule. */
  private async resolveOwnerId(
    auth: ScopeAuth,
    requested: string | undefined,
    session: ClientSession,
  ): Promise<Types.ObjectId> {
    const ownerId = new Types.ObjectId(requested ?? auth.userId);

    switch (auth.role) {
      case 'admin':
        break;
      case 'rep':
        if (ownerId.toString() !== auth.userId) {
          throw ownerNotAllowed();
        }
        break;
      case 'manager':
        if (!(await canAccessOwner(auth, ownerId))) {
          throw ownerNotAllowed();
        }
        break;
      default:
        throw ownerNotAllowed();
    }

    const owner = await UserModel.findOne({ _id: ownerId, isActive: true })
      .select('_id')
      .session(session)
      .lean()
      .exec();
    if (!owner) {
      throw invalidOwner();
    }
    return ownerId;
  }

  /** An explicit status must belong to the company; the default is the first by position. */
  private async resolveStatusId(
    statusId: string | undefined,
    session: ClientSession,
  ): Promise<Types.ObjectId> {
    const status = statusId
      ? await LeadStatusModel.findOne({ _id: new Types.ObjectId(statusId) })
          .select('_id')
          .session(session)
          .lean()
          .exec()
      : await LeadStatusModel.findOne({})
          .sort({ position: 1 })
          .select('_id')
          .session(session)
          .lean()
          .exec();
    if (!status) {
      throw invalidStatus();
    }
    return status._id;
  }

  async list(auth: ScopeAuth, query: ListLeadsQuery): Promise<LeadListResponse> {
    const scope = await buildOwnerScopeFilter(auth, 'ownerId');

    const conditions: Array<Record<string, unknown>> = [scope];
    if (query.name) {
      // Search for literal text, including punctuation in company names.
      const literal = query.name.replace(/[.*+?^${}()[\]\\]/g, '\\$&');
      conditions.push({ name: { $regex: literal, $options: 'i' } });
    }
    if (query.cursor) {
      conditions.push({ _id: { $gt: new Types.ObjectId(query.cursor) } });
    }
    if (query.statusId) {
      conditions.push({ statusId: new Types.ObjectId(query.statusId) });
    }
    if (query.ownerId) {
      // Combined with the role scope, so a rep filtering by someone else's id gets nothing.
      conditions.push({ ownerId: new Types.ObjectId(query.ownerId) });
    }
    if (query.source) {
      conditions.push({ source: query.source });
    }
    if (query.tag) {
      conditions.push({ tags: query.tag });
    }
    if (query.phone) {
      conditions.push({ phone: query.phone });
    }

    const rows = await LeadModel.find(andFilter(conditions))
      .sort({ _id: 1 })
      .limit(query.limit + 1)
      .exec();

    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toLeadResponse),
      nextCursor: rows.length > query.limit && last ? last._id.toString() : null,
    };
  }

  async get(auth: ScopeAuth, id: string): Promise<LeadResponse> {
    return toLeadResponse(await this.findScopedLead(auth, id, null));
  }

  async importRows(auth: ScopeAuth, input: ImportLeadsInput) {
    if (input.assignment) assignmentPool(auth);
    const results: ImportResult[] = [];
    // Each row uses the normal create transaction, including scope checks and the audit entry.
    for (const row of input.rows) {
      const parsed = createLeadSchema.safeParse(row);
      if (!parsed.success) {
        const fields = parsed.error.issues.map(issue => String(issue.path[0]));
        results.push({ status: 'invalid', message: 'Invalid fields: ' + fields.join(', ') });
        continue;
      }
      try {
        await this.create(auth, { ...parsed.data, ownerId: input.ownerId, assignment: input.assignment, statusId: input.statusId });
        results.push({ status: 'created' });
      } catch (error) {
        if (error instanceof ConflictError && error.code === 'PHONE_TAKEN') {
          results.push({ status: 'duplicate' });
        } else if (error instanceof AppError && ['INVALID_OWNER', 'INVALID_STATUS'].includes(error.code)) {
          throw new NotFoundError('IMPORT_TARGET_NOT_FOUND', 'Owner or status unavailable');
        } else {
          throw error;
        }
      }
    }
    return { results };
  }

  /** Creates the lead and its audit entry in one transaction. */
  async create(auth: ScopeAuth, input: CreateLeadInput): Promise<LeadResponse> {
    const pool = input.assignment ? assignmentPool(auth) : undefined;
    if (pool) await prepareRotation(pool);
    try {
      return await mongoose.connection.transaction(async (session) => {
        const ownerId = pool ? await nextRep(pool, session) : await this.resolveOwnerId(auth, input.ownerId, session);
        const statusId = await this.resolveStatusId(input.statusId, session);

        const lead = new LeadModel({
          ownerId,
          statusId,
          name: input.name,
          phone: input.phone,
          ...(input.altPhone ? { altPhone: input.altPhone } : {}),
          ...(input.email ? { email: input.email } : {}),
          ...(input.source ? { source: input.source } : {}),
          tags: input.tags ?? [],
          createdBy: new Types.ObjectId(auth.userId),
        });
        await lead.save({ session });

        await writeAuditLog(
          {
            actorId: auth.userId, action: 'lead.create', entity: 'Lead', entityId: lead._id,
            toOwnerId: ownerId, assignment: input.assignment ?? 'manual',
          },
          session,
        );
        return toLeadResponse(lead);
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  async update(auth: ScopeAuth, id: string, input: UpdateLeadInput): Promise<LeadResponse> {
    try {
      return await mongoose.connection.transaction(async (session) => {
        const lead = await this.findScopedLead(auth, id, session);

        if (input.name !== undefined) lead.name = input.name;
        if (input.phone !== undefined) lead.phone = input.phone;
        applyNullable(lead, 'altPhone', input.altPhone);
        applyNullable(lead, 'email', input.email);
        applyNullable(lead, 'source', input.source);
        if (input.tags !== undefined) lead.set('tags', input.tags);
        const fromStatusId = lead.statusId;
        if (input.statusId !== undefined) {
          lead.statusId = await this.resolveStatusId(input.statusId, session);
        }

        // Audit only when something really changed (setting the same value is not a change).
        const changed = lead.isModified();
        await lead.save({ session });

        if (changed) {
          await writeAuditLog(
            {
              actorId: auth.userId, action: 'lead.update', entity: 'Lead', entityId: lead._id,
              ...(!fromStatusId.equals(lead.statusId) && { fromStatusId, toStatusId: lead.statusId }),
            },
            session,
          );
        }
        return toLeadResponse(lead);
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  /** Deletes the lead, its notes and tasks, and writes the audit entry in one transaction. Route allows manager/admin. */
  async remove(auth: ScopeAuth, id: string): Promise<void> {
    await mongoose.connection.transaction(async (session) => {
      const lead = await this.findScopedLead(auth, id, session);
      await LeadNoteModel.deleteMany({ leadId: lead._id }, { session }).exec();
      await TaskModel.deleteMany({ leadId: lead._id }, { session }).exec();
      // Call history stays; only the link to the deleted lead is removed.
      await CallModel.updateMany({ leadId: lead._id }, { $unset: { leadId: 1 } }, { session }).exec();
      await LeadModel.deleteOne({ _id: lead._id }, { session }).exec();
      await writeAuditLog(
        { actorId: auth.userId, action: 'lead.delete', entity: 'Lead', entityId: lead._id },
        session,
      );
    });
  }

  /**
   * Changes the owner. Route allows manager/admin. A manager can only move leads that are
   * in their scope, and only to their own team. Same owner again is a no-op (no audit entry).
   */
  async assign(auth: ScopeAuth, id: string, input: AssignLeadInput): Promise<LeadResponse> {
    return mongoose.connection.transaction(async (session) => {
      const lead = await this.findScopedLead(auth, id, session);
      const ownerId = await this.resolveOwnerId(auth, input.ownerId, session);

      if (lead.ownerId.equals(ownerId)) {
        return toLeadResponse(lead);
      }

      const fromOwnerId = lead.ownerId;
      lead.ownerId = ownerId;
      await lead.save({ session });

      await writeAuditLog(
        {
          actorId: auth.userId, action: 'lead.assign', entity: 'Lead', entityId: lead._id,
          fromOwnerId, toOwnerId: ownerId, assignment: 'manual',
        },
        session,
      );
      return toLeadResponse(lead);
    });
  }
}

export const defaultLeadsService = new LeadsService();
