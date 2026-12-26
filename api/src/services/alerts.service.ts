import type { AlertsQuery, WorkspaceAlerts } from '@mergedialix/shared';
import type { Types } from 'mongoose';
import { CallModel } from '../models/call.model';
import { TaskModel } from '../models/task.model';
import { UserModel } from '../models/user.model';
import { buildOwnerScopeFilter, type ScopeAuth } from './role-scope.service';

const previewSize = 8;
const hour = 3_600_000;

// A full two hours must have elapsed within the same weekday shift, 09:00–18:00 IST.
export function activityWindow(now: Date) {
  const local = new Date(now.getTime() + 330 * 60_000);
  const weekday = local.getUTCDay();
  const currentHour = local.getUTCHours();
  if (weekday === 0 || weekday === 6 || currentHour < 11 || currentHour >= 18) return null;
  return new Date(now.getTime() - 2 * hour);
}

async function callAlerts(auth: ScopeAuth, now: Date, afterRep?: string) {
  const since = activityWindow(now);
  if (!since || auth.role === 'rep') {
    return { inactive: [], inactiveCount: 0, since: null, nextRep: null };
  }
  const roster = await UserModel.find({
    role: 'rep', isActive: true, createdAt: { $lte: since },
    ...(auth.role === 'admin' ? {} : { managerId: auth.userId }),
  }).select('_id name').sort({ _id: 1 }).lean().exec();
  const logged = await CallModel.aggregate<{ _id: Types.ObjectId }>([
    { $match: {
      repId: { $in: roster.map(rep => rep._id) }, direction: 'outgoing',
      startedAt: { $gte: since, $lte: now },
    } },
    { $group: { _id: '$repId' } },
  ]).exec();
  const called = new Set(logged.map(row => String(row._id)));
  const missing = roster.filter(rep => !called.has(String(rep._id)));
  const cursor = afterRep?.toLowerCase();
  const remaining = cursor ? missing.filter(rep => String(rep._id) > cursor) : missing;
  const inactive = remaining.slice(0, previewSize).map(rep => ({ id: String(rep._id), name: rep.name }));
  return {
    since: since.toISOString(), inactiveCount: missing.length, inactive,
    nextRep: remaining.length > previewSize ? inactive.at(-1)?.id ?? null : null,
  };
}

export async function getAlerts(auth: ScopeAuth, query: AlertsQuery, now = new Date()): Promise<WorkspaceAlerts> {
  const scope = await buildOwnerScopeFilter(auth, 'assignedTo');
  const filter = { ...scope, status: 'pending' as const, dueAt: { $lt: now } };
  const [overdueCount, tasks, activity] = await Promise.all([
    TaskModel.countDocuments(filter).exec(),
    TaskModel.find(filter).select('title assignedTo dueAt')
      .sort({ dueAt: 1, _id: 1 }).limit(previewSize).lean().exec(),
    callAlerts(auth, now, query.afterRep),
  ]);
  const people = tasks.length ? await UserModel.find({ _id: { $in: tasks.map(t => t.assignedTo) } })
    .select('_id name').lean().exec() : [];
  const names = new Map(people.map(person => [String(person._id), person.name]));
  return {
    asOf: now.toISOString(), overdueCount,
    overdue: tasks.map(task => ({
      id: String(task._id), title: task.title, dueAt: task.dueAt.toISOString(),
      assignee: names.get(String(task.assignedTo)) ?? 'Former member',
    })),
    ...activity,
  };
}
