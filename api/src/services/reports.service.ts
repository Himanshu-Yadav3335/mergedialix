import type { TeamActivityQuery } from '@mergedialix/shared';
import type { Types } from 'mongoose';
import { CallModel } from '../models/call.model';
import { TaskModel } from '../models/task.model';
import { UserModel } from '../models/user.model';
import type { ScopeAuth } from './role-scope.service';

interface CallTotals {
  _id: Types.ObjectId;
  callsMade: number;
  connectedCalls: number;
  missedCalls: number;
  talkTimeSeconds: number;
}

export async function getTeamActivity(auth: ScopeAuth, query: TeamActivityQuery) {
  const date = query.date ?? new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const start = new Date(date + 'T00:00:00+05:30');
  const day = { $gte: start, $lt: new Date(start.getTime() + 86_400_000) };

  // Page the roster first so reps without activity still appear.
  const rows = await UserModel.find({
    role: 'rep',
    ...(auth.role === 'admin' ? {} : { managerId: auth.userId }),
    ...(query.cursor ? { _id: { $gt: query.cursor } } : {}),
  }).select('_id name').sort({ _id: 1 }).limit(query.limit + 1).lean().exec();
  const reps = rows.slice(0, query.limit);
  const ids = reps.map(rep => rep._id);
  const outgoing = { $eq: ['$direction', 'outgoing'] };
  const missed = { $eq: ['$direction', 'missed'] };
  const [calls, tasks] = await Promise.all([
    CallModel.aggregate<CallTotals>([
      { $match: { repId: { $in: ids }, startedAt: day } },
      { $group: {
        _id: '$repId',
        callsMade: { $sum: { $cond: [outgoing, 1, 0] } },
        connectedCalls: { $sum: { $cond: [
          { $and: [outgoing, { $gt: ['$durationSeconds', 0] }] }, 1, 0,
        ] } },
        missedCalls: { $sum: { $cond: [missed, 1, 0] } },
        talkTimeSeconds: { $sum: { $cond: [missed, 0, '$durationSeconds'] } },
      } },
    ]).exec(),
    TaskModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { assignedTo: { $in: ids }, status: 'pending', dueAt: day } },
      { $group: { _id: '$assignedTo', count: { $sum: 1 } } },
    ]).exec(),
  ]);

  const byRep = new Map(calls.map(row => [String(row._id), row]));
  const due = new Map(tasks.map(row => [String(row._id), row.count]));
  const items = reps.map(rep => {
    const repId = String(rep._id);
    const totals = byRep.get(repId);
    return {
      repId, name: rep.name,
      callsMade: totals?.callsMade ?? 0,
      connectedCalls: totals?.connectedCalls ?? 0,
      missedCalls: totals?.missedCalls ?? 0,
      talkTimeSeconds: totals?.talkTimeSeconds ?? 0,
      followUpsDue: due.get(repId) ?? 0,
    };
  });
  return { date, items, nextCursor: rows.length > query.limit ? items.at(-1)?.repId : null };
}
