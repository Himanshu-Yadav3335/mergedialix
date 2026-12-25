import type { ClientSession } from 'mongoose';
import { ConflictError, ForbiddenError } from '../errors/app-error';
import { AssignmentCursorModel } from '../models/assignment-cursor.model';
import { UserModel } from '../models/user.model';
import type { ScopeAuth } from './role-scope.service';

export function assignmentPool(auth: ScopeAuth) {
  if (auth.role === 'admin') return 'company';
  if (auth.role === 'manager') return auth.userId;
  throw new ForbiddenError('OWNER_NOT_ALLOWED', 'Only admins and managers can use round-robin assignment.');
}

export async function prepareRotation(pool: string) {
  // Initialize outside the transaction so simultaneous first assignments share a cursor.
  // No turn is consumed until the lead and audit event commit.
  await AssignmentCursorModel.updateOne({ pool }, { $setOnInsert: { pool } }, { upsert: true }).exec();
}

export async function nextRep(pool: string, session: ClientSession) {
  const cursor = await AssignmentCursorModel.findOne({ pool }).session(session).orFail().exec();
  const eligible = { role: 'rep' as const, isActive: true, ...(pool === 'company' ? {} : { managerId: pool }) };
  const first = (after?: typeof cursor.lastOwnerId) => UserModel.findOne({
    ...eligible, ...(after ? { _id: { $gt: after } } : {}),
  }).select('_id').sort({ _id: 1 }).session(session).lean().exec();

  // A stable ID order survives renames, deactivations and changes in team membership.
  const rep = await first(cursor.lastOwnerId) ?? (cursor.lastOwnerId ? await first() : null);
  if (!rep) {
    throw new ConflictError('NO_ACTIVE_REPS', 'No active sales reps available. Choose a manual owner or add a rep.');
  }
  cursor.lastOwnerId = rep._id;
  await cursor.save({ session });
  return rep._id;
}
