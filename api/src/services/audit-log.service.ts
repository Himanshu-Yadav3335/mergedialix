import { Types, type ClientSession } from 'mongoose';
import type { AuditAction } from '@mergedialix/shared';
import { AuditLogModel } from '../models/audit-log.model';

export interface AuditLogEntry {
  fromOwnerId?: Types.ObjectId;
  toOwnerId?: Types.ObjectId;
  assignment?: 'manual' | 'round-robin';
  fromStatusId?: Types.ObjectId;
  toStatusId?: Types.ObjectId;
  actorId: string | Types.ObjectId;
  action: AuditAction;
  entity: string;
  entityId: string | Types.ObjectId;
}

/**
 * Writes one audit entry. companyId is never passed in: the tenant plugin sets it from
 * the active tenant context and throws TenantContextError if there is none.
 * Pass the active session so the entry commits or rolls back with the change it records.
 * Only ids, assignment method and the action name are stored: no names, phones or emails.
 */
export async function writeAuditLog(
  entry: AuditLogEntry,
  session?: ClientSession,
): Promise<void> {
  await AuditLogModel.create(
    [
      {
        actorId: new Types.ObjectId(String(entry.actorId)),
        fromOwnerId: entry.fromOwnerId,
        toOwnerId: entry.toOwnerId,
        assignment: entry.assignment,
        fromStatusId: entry.fromStatusId,
        toStatusId: entry.toStatusId,
        action: entry.action,
        entity: entry.entity,
        entityId: new Types.ObjectId(String(entry.entityId)),
      },
    ],
    session ? { session } : {},
  );
}
