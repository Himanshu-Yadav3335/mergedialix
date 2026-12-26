import type { DashboardSummary } from '@mergedialix/shared';
import type { Types } from 'mongoose';
import { CallModel } from '../models/call.model';
import { LeadModel } from '../models/lead.model';
import { LeadStatusModel } from '../models/lead-status.model';
import { TaskModel } from '../models/task.model';
import { buildOwnerScopeFilter, type ScopeAuth } from './role-scope.service';

const day = 86_400_000;
const ist = 330 * 60_000;

export async function getDashboard(auth: ScopeAuth, now = new Date()): Promise<DashboardSummary> {
  const midnight = Math.floor((now.getTime() + ist) / day) * day - ist;
  const start = midnight - 6 * day;
  const tomorrow = new Date(midnight + day);
  const [leadScope, callScope, taskScope] = await Promise.all([
    buildOwnerScopeFilter(auth, 'ownerId'),
    buildOwnerScopeFilter(auth, 'repId'),
    buildOwnerScopeFilter(auth, 'assignedTo'),
  ]);
  const pending = { ...taskScope, status: 'pending' } as const;
  const [groups, sources, statuses, calls, overdue, remainingToday, tasks] = await Promise.all([
    LeadModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: leadScope },
      { $group: { _id: '$statusId', count: { $sum: 1 } } },
    ]).exec(),
    LeadModel.aggregate<DashboardSummary['sources'][number]>([
      { $match: leadScope },
      { $group: { _id: { $ifNull: ['$source', ''] }, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 5 },
      { $project: { _id: 0, source: { $cond: [{ $eq: ['$_id', ''] }, null, '$_id'] }, count: 1 } },
    ]).exec(),
    LeadStatusModel.find().select('name color').sort({ position: 1 }).lean().exec(),
    CallModel.aggregate<{ _id: string; made: number; connected: number }>([
      { $match: {
        ...callScope, direction: 'outgoing', startedAt: { $gte: new Date(start), $lte: now },
      } },
      { $group: {
        _id: { $dateToString: { date: '$startedAt', format: '%Y-%m-%d', timezone: '+05:30' } },
        made: { $sum: 1 },
        connected: { $sum: { $cond: [{ $gt: ['$durationSeconds', 0] }, 1, 0] } },
      } },
    ]).exec(),
    TaskModel.countDocuments({ ...pending, dueAt: { $lt: now } }).exec(),
    TaskModel.countDocuments({ ...pending, dueAt: { $gte: now, $lt: tomorrow } }).exec(),
    TaskModel.find({ ...pending, dueAt: { $gte: now } }).select('title dueAt')
      .sort({ dueAt: 1, _id: 1 }).limit(5).lean().exec(),
  ]);

  const counts = new Map(groups.map(group => [String(group._id), group.count]));
  const pipeline = statuses.map(status => {
    const id = String(status._id);
    const count = counts.get(id) ?? 0;
    counts.delete(id);
    return { id, name: status.name, count, ...(status.color && { color: status.color }) };
  });
  if (counts.size) {
    pipeline.push({ id: 'unknown', name: 'Unknown status', count: [...counts.values()].reduce((a, b) => a + b, 0) });
  }
  const activity = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start + ist + i * day).toISOString().slice(0, 10);
    const row = calls.find(item => item._id === date);
    return { date, made: row?.made ?? 0, connected: row?.connected ?? 0 };
  });
  return {
    asOf: now.toISOString(), pipeline, sources, activity, overdue, remainingToday,
    nextTasks: tasks.map(task => ({ id: String(task._id), title: task.title, dueAt: task.dueAt.toISOString() })),
  };
}
