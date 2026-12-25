import { Types } from 'mongoose';
import type { TimelineEvent, TimelineQuery } from '@mergedialix/shared';
import { AuditLogModel } from '../models/audit-log.model';
import { CallModel } from '../models/call.model';
import { LeadNoteModel } from '../models/lead-note.model';
import { UserModel } from '../models/user.model';
import { TaskModel } from '../models/task.model';
import { buildOwnerScopeFilter, type ScopeAuth } from './role-scope.service';

// Lead access is checked by LeadsService.get. Calls and tasks also have independent owners.
export async function listTimeline(auth: ScopeAuth, leadId: string, { cursor, limit }: TimelineQuery) {
  function before(field: string) {
    if (!cursor) return {};
    const at = new Date(cursor.slice(0, 24));
    return { $or: [
      { [field]: { $lt: at } },
      { [field]: at, _id: { $lt: new Types.ObjectId(cursor.slice(25)) } },
    ] };
  }
  const callScope = await buildOwnerScopeFilter(auth, 'repId');
  const taskScope = await buildOwnerScopeFilter(auth, 'assignedTo');
  const [calls, notes, tasks, changes, assignments] = await Promise.all([
    CallModel.find({ leadId, ...callScope, ...before('startedAt') })
      .select('startedAt direction durationSeconds note')
      .sort({ startedAt: -1, _id: -1 }).limit(limit + 1).lean().exec(),
    LeadNoteModel.find({ leadId, ...before('createdAt') }).select('createdAt body')
      .sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean().exec(),
    TaskModel.find({ leadId, ...taskScope, ...before('createdAt') })
      .select('createdAt title status dueAt')
      .sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean().exec(),
    AuditLogModel.find({
      entity: 'Lead', entityId: leadId, action: 'lead.update',
      toStatusId: { $exists: true }, ...before('createdAt'),
    }).select('createdAt fromStatusId toStatusId')
      .sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean().exec(),
    AuditLogModel.find({
      entity: 'Lead', entityId: leadId, action: { $in: ['lead.create', 'lead.assign'] },
      toOwnerId: { $exists: true }, ...before('createdAt'),
    }).select('createdAt fromOwnerId toOwnerId assignment')
      .sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean().exec(),
  ]);

  // Fetch one extra per source, then apply the same descending order across sources.
  const events: TimelineEvent[] = [];
  for (const call of calls) events.push({
    kind: 'call', id: String(call._id), at: call.startedAt.toISOString(),
    direction: call.direction, durationSeconds: call.durationSeconds, note: call.note ?? undefined,
  });
  for (const note of notes) events.push({
    kind: 'note', id: String(note._id), at: note.createdAt.toISOString(), body: note.body,
  });
  for (const task of tasks) events.push({
    kind: 'task', id: String(task._id), at: task.createdAt.toISOString(),
    title: task.title, status: task.status, dueAt: task.dueAt.toISOString(),
  });
  for (const change of changes) events.push({
    kind: 'status', id: String(change._id), at: change.createdAt.toISOString(),
    from: String(change.fromStatusId), to: String(change.toStatusId),
  });
  if (assignments.length) {
    const ids = assignments.flatMap(row => [row.fromOwnerId, row.toOwnerId]).filter(Boolean);
    // A transfer can make a lead visible without granting access to the previous owner's team.
    const scope = auth.role === 'admin' ? {} : auth.role === 'manager'
      ? { $or: [{ _id: auth.userId }, { managerId: auth.userId }] }
      : { _id: auth.userId };
    const users = await UserModel.find({ $and: [{ _id: { $in: ids } }, scope] })
      .select('name').lean().exec();
    const names = new Map(users.map(user => [String(user._id), user.name]));
    const name = (id: unknown) => names.get(String(id)) ?? 'Another member';
    for (const row of assignments) events.push({
      kind: 'assignment', id: String(row._id), at: row.createdAt.toISOString(),
      owner: name(row.toOwnerId), method: row.assignment === 'round-robin' ? 'round-robin' : 'manual',
      ...(row.fromOwnerId ? { previousOwner: name(row.fromOwnerId) } : {}),
    });
  }
  events.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  const items = events.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: last && events.length > limit ? last.at + '_' + last.id : null };
}
