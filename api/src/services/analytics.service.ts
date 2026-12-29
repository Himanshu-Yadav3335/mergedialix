import type { AnalyticsQuery, SalesAnalytics, SalesMetrics } from '@mergedialix/shared';
import type { Types } from 'mongoose';
import { NotFoundError } from '../errors/app-error';
import { CallModel } from '../models/call.model';
import { LeadModel } from '../models/lead.model';
import { LeadStatusModel } from '../models/lead-status.model';
import type { ScopeAuth } from './role-scope.service';
import { csvName, reportScope } from './reports.service';

const blank = (): SalesMetrics => ({
  leads: 0, converted: 0, outgoing: 0, connected: 0, missed: 0, talkSeconds: 0,
});

function bucket(day: string, query: AnalyticsQuery) {
  const date = new Date(day);
  if (query.interval === 'week') date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  if (query.interval === 'month') date.setUTCDate(1);
  const start = date.toISOString().slice(0, 10);
  return start < query.from ? query.from : start;
}

const ist = (field: string) => ({ $dateToString: { date: field, format: '%Y-%m-%d', timezone: '+05:30' } });
type Group = { rep: Types.ObjectId; day: string };
type LeadGroup = { _id: Group & { stage: Types.ObjectId }; count: number };
type CallGroup = Pick<SalesMetrics, 'outgoing' | 'connected' | 'missed' | 'talkSeconds'> & { _id: Group };

export async function getAnalytics(auth: ScopeAuth, query: AnalyticsQuery): Promise<SalesAnalytics> {
  const { reps, period } = await reportScope(auth, query);
  const ids = reps.map(rep => rep._id);
  const statuses = await LeadStatusModel.find().select('name').sort({ position: 1 }).lean();
  const target = query.stageId
    ? statuses.find(row => String(row._id) === query.stageId?.toLowerCase())
    : statuses.find(row => /^won$/i.test(row.name.trim()));
  if (query.stageId && !target) throw new NotFoundError();
  const stageId = target ? String(target._id) : null;
  const outgoing = { $eq: ['$direction', 'outgoing'] };
  const connected = { $and: [outgoing, { $gt: ['$durationSeconds', 0] }] };
  const [leads, calls] = await Promise.all([
    LeadModel.aggregate<LeadGroup>([
      { $match: { ownerId: { $in: ids }, createdAt: period } },
      { $group: {
        _id: { rep: '$ownerId', day: ist('$createdAt'), stage: '$statusId' },
        count: { $sum: 1 },
      } },
    ]).exec(),
    CallModel.aggregate<CallGroup>([
      { $match: { repId: { $in: ids }, startedAt: period, direction: { $in: ['outgoing', 'missed'] } } },
      { $group: {
        _id: { rep: '$repId', day: ist('$startedAt') },
        outgoing: { $sum: { $cond: [outgoing, 1, 0] } },
        connected: { $sum: { $cond: [connected, 1, 0] } },
        missed: { $sum: { $cond: [{ $eq: ['$direction', 'missed'] }, 1, 0] } },
        talkSeconds: { $sum: { $cond: [connected, '$durationSeconds', 0] } },
      } },
    ]).exec(),
  ]);

  const totals = blank();
  const trend = new Map<string, SalesMetrics>();
  for (let ms = Date.parse(query.from); ms <= Date.parse(query.to); ms += 86400000) {
    trend.set(bucket(new Date(ms).toISOString().slice(0, 10), query), blank());
  }
  const leaders = reps.map(rep => ({ ...blank(), id: String(rep._id), name: rep.name }));
  const byRep = new Map(leaders.map(row => [row.id, row]));
  const counts = new Map<string, number>();
  function destinations(group: Group) {
    return [totals, trend.get(bucket(group.day, query))!, byRep.get(String(group.rep))!];
  }
  for (const { _id, count } of leads) {
    const id = String(_id.stage);
    counts.set(id, (counts.get(id) ?? 0) + count);
    for (const row of destinations(_id)) {
      row.leads += count;
      if (id === stageId) row.converted += count;
    }
  }
  for (const call of calls) {
    for (const row of destinations(call._id)) {
      row.outgoing += call.outgoing;
      row.connected += call.connected;
      row.missed += call.missed;
      row.talkSeconds += call.talkSeconds;
    }
  }
  const stages = statuses.map(status => {
    const id = String(status._id);
    const count = counts.get(id) ?? 0;
    counts.delete(id);
    return { id, name: status.name, count };
  });
  if (counts.size) stages.push({ id: 'unknown', name: 'Unknown stage', count: [...counts.values()].reduce((a, b) => a + b, 0) });
  leaders.sort((a, b) => b.converted - a.converted || b.connected - a.connected || a.id.localeCompare(b.id));
  return { totals, stages, stageId, leaders, repCount: leaders.length,
    trend: Array.from(trend, ([date, metrics]) => ({ date, ...metrics })) };
}

export function analyticsCsv(report: SalesAnalytics, query: AnalyticsQuery) {
  const target = report.stages.find(s => s.id === report.stageId)?.name ?? '';
  const header = 'From IST,To IST,Conversion stage,Group,Label,Leads,Converted,Conversion %,Outgoing,Connected,Missed,Average connected seconds';
  function line(group: string, label: string, row: SalesMetrics) {
    return [query.from, query.to, csvName(target), group, csvName(label), row.leads,
      target ? row.converted : '', target && row.leads ? (100 * row.converted / row.leads).toFixed(1) : '',
      row.outgoing, row.connected, row.missed, row.connected ? Math.round(row.talkSeconds / row.connected) : '',
    ].join(',');
  }
  return '\uFEFF' + [
    header, line('Total', 'All selected reps', report.totals),
    ...report.trend.map(row => line(query.interval, row.date, row)),
    ...report.leaders.map(row => line('Rep', row.name, row)),
    ...report.stages.map(row => [query.from, query.to, csvName(target), 'Stage', csvName(row.name), row.count, '', '', '', '', '', ''].join(',')),
  ].join('\r\n') + '\r\n';
}
