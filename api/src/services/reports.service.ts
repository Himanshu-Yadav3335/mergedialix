import type { ReportFilters, TeamActivityQuery } from '@mergedialix/shared';
import type { Types } from 'mongoose';
import { ForbiddenError, NotFoundError } from '../errors/app-error';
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
  const date = query.from ?? query.date ?? new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const filters = { ...query, from: date, to: query.to ?? date };
  if (!query.from) {
    // Preserve bounded roster reads for single-day clients that don't need overall totals.
    const rows = await activityRows(auth, filters, query);
    const items = rows.slice(0, query.limit);
    return { date, items, nextCursor: rows.length > query.limit ? items.at(-1)?.repId : null };
  }
  const rows = await activityRows(auth, filters);
  const cursor = query.cursor?.toLowerCase();
  const start = cursor ? rows.findIndex(row => row.repId > cursor) : 0;
  const items = start < 0 ? [] : rows.slice(start, start + query.limit);
  const nextCursor = start >= 0 && start + query.limit < rows.length ? items.at(-1)?.repId : null;

  const totals = { callsMade: 0, connectedCalls: 0, missedCalls: 0, talkTimeSeconds: 0, followUpsDue: 0 };
  for (const row of rows) {
    totals.callsMade += row.callsMade;
    totals.connectedCalls += row.connectedCalls;
    totals.missedCalls += row.missedCalls;
    totals.talkTimeSeconds += row.talkTimeSeconds;
    totals.followUpsDue += row.followUpsDue;
  }
  return { date, to: filters.to, items, nextCursor, totals, repCount: rows.length };
}

export async function reportScope(auth: ScopeAuth, filters: ReportFilters, page?: TeamActivityQuery) {
  const { from, to, repId, managerId } = filters;
  if (auth.role !== 'admin' && (auth.role !== 'manager' || (managerId && managerId !== auth.userId))) {
    throw new ForbiddenError();
  }
  const team = auth.role === 'manager' ? auth.userId : managerId;
  if (managerId && auth.role === 'admin' && !await UserModel.exists({ _id: managerId, role: 'manager' })) {
    throw new NotFoundError();
  }
  const period = {
    $gte: new Date(from + 'T00:00:00+05:30'),
    $lt: new Date(Date.parse(to + 'T00:00:00+05:30') + 86_400_000),
  };

  // The same scoped roster drives totals, pages and exports, including reps with zero activity.
  const roster = UserModel.find({
    role: 'rep',
    ...(team ? { managerId: team } : {}),
    ...(repId ? { _id: repId } : {}),
  }).select('_id name').sort({ _id: 1 });
  if (page) {
    if (page.cursor && !repId) roster.where({ _id: { $gt: page.cursor } });
    roster.limit(page.limit + 1);
  }
  const reps = await roster.lean().exec();
  if (repId && !reps.length) throw new NotFoundError();
  return { reps, period };
}

async function activityRows(auth: ScopeAuth, filters: ReportFilters, page?: TeamActivityQuery) {
  const { repId } = filters;
  const { reps, period } = await reportScope(auth, filters, page);
  if (repId && page?.cursor && repId.toLowerCase() <= page.cursor.toLowerCase()) return [];
  const ids = reps.map(rep => rep._id);
  const outgoing = { $eq: ['$direction', 'outgoing'] };
  const missed = { $eq: ['$direction', 'missed'] };
  const [calls, tasks] = await Promise.all([
    CallModel.aggregate<CallTotals>([
      { $match: { repId: { $in: ids }, startedAt: period } },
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
      { $match: { assignedTo: { $in: ids }, status: 'pending', dueAt: period } },
      { $group: { _id: '$assignedTo', count: { $sum: 1 } } },
    ]).exec(),
  ]);

  const byRep = new Map(calls.map(row => [String(row._id), row]));
  const due = new Map(tasks.map(row => [String(row._id), row.count]));
  return reps.map(rep => {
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
}

export function csvName(name: string) {
  // Spreadsheet applications may evaluate formulas even inside quoted CSV cells.
  const safe = /^[\s\u0000-\u001f]*[=+@-]/u.test(name) ? "'" + name : name;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export async function exportTeamActivity(auth: ScopeAuth, filters: ReportFilters) {
  const rows = await activityRows(auth, filters);
  const lines = rows.map(row => [
    filters.from, filters.to, csvName(row.name), row.callsMade, row.connectedCalls,
    row.talkTimeSeconds, row.missedCalls, row.followUpsDue,
  ].join(','));
  const header = 'From (IST),To (IST),Rep,Calls made,Connected,Talk time (seconds),Missed,Follow-ups due';
  return '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n';
}
