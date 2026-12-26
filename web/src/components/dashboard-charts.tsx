import { stageInk } from '@/lib/pipeline';
import { useState } from 'react';
import type { DashboardSummary } from '@mergedialix/shared';

type Activity = DashboardSummary['activity'];
type Pipeline = DashboardSummary['pipeline'];

const palette = ['#2854e5', '#13a798', '#f3ae43', '#8b72d8', '#e57688', '#7093bc'];
const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' });

export function CallChart({ activity }: { activity: Activity }) {
  const peak = Math.max(1, ...activity.map(day => day.made));
  const step = Math.ceil(peak / 4);
  const scale = step * 4;
  const made = activity.reduce((sum, day) => sum + day.made, 0);
  const connected = activity.reduce((sum, day) => sum + day.connected, 0);
  return (
    <section className="panel min-w-0 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold tracking-tight">Call activity</h2>
          <p className="mt-1 text-xs text-slate-500">Last 7 days · {made} outgoing · {connected} connected</p>
        </div>
        <div className="flex gap-4 text-xs text-slate-600">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-blue-600" />Outgoing</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-teal-500" />Connected</span>
        </div>
      </div>
      <div className="relative mt-9 mb-7 ml-8 h-44 text-xs text-slate-500">
        {[0, 1, 2, 3, 4].map(n => (
          <div key={n} aria-hidden="true" className="absolute w-full border-t border-dashed border-slate-200" style={{ bottom: n * 25 + '%' }}>
            <span className="absolute right-full -translate-y-1/2 pr-2 tabular-nums">{step * n}</span>
          </div>
        ))}
        <div className="absolute inset-0 grid grid-cols-7">
          {activity.map(day => {
            const description = day.date + ', ' + day.made + ' outgoing, ' + day.connected + ' connected';
            return (
              <div key={day.date} role="img" tabIndex={0} aria-label={description}
                className="group relative flex h-full items-end justify-center gap-0.5 hover:bg-slate-50/50">
                <span className="w-[27%] max-w-5 rounded-t bg-blue-600" style={{ height: day.made / scale * 100 + '%' }} />
                <span className="w-[27%] max-w-5 rounded-t bg-teal-500" style={{ height: day.connected / scale * 100 + '%' }} />
                <span className="absolute top-full mt-2 text-[11px]">{weekday.format(new Date(day.date))}</span>
                <span className="pointer-events-none absolute -top-7 z-10 hidden whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-white group-hover:block group-focus:block">
                  {day.made} / {day.connected}
                </span>
              </div>
            );
          })}
        </div>
        {!made && <span className="absolute inset-x-0 top-1/2 text-center">No outgoing calls yet</span>}
      </div>
    </section>
  );
}

export function PipelineChart({ data, total }: { data: DashboardSummary; total: number }) {
  const [bySource, setBySource] = useState(false);
  const sources: Pipeline = data.sources.map(({ source, count }) => ({
    id: source === null ? 'missing' : 'source-' + source, name: source ?? 'Unspecified', count,
  }));
  const remaining = total - sources.reduce((sum, row) => sum + row.count, 0);
  if (remaining > 0) sources.push({ id: 'other-sources', name: 'All other sources', count: remaining });
  const pipeline = bySource ? sources : data.pipeline;
  const ink = (i: number) => bySource ? palette[i % palette.length] : stageInk(i, pipeline[i]?.color);
  let offset = 0;
  const stops = pipeline.map(({ count }, index) => {
    const start = offset;
    offset += total ? count / total * 100 : 0;
    return ink(index) + ' ' + start + '% ' + offset + '%';
  });
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold tracking-tight">Lead pipeline</h2>
        <select aria-label="Group leads by" className="rounded-lg border border-slate-200 p-2 text-sm"
          value={bySource ? 'source' : 'status'} onChange={event => setBySource(event.target.value === 'source')}>
          <option value="status">By status</option>
          <option value="source">By source</option>
        </select>
      </div>
      <p className="mt-1 text-xs text-slate-500">{bySource ? 'Top five sources by lead count' : 'All leads by current status'}</p>
      <div className="mt-5 flex min-h-48 flex-wrap items-center gap-6">
        <div aria-hidden="true" className="mx-auto grid size-36 shrink-0 place-items-center rounded-full"
          style={{ background: total ? 'conic-gradient(' + stops.join(',') + ')' : '#e2e8f0' }}>
          <div className="grid size-28 place-content-center rounded-full bg-white text-center">
            <strong className="text-2xl tracking-tight">{total.toLocaleString('en-IN')}</strong>
            <span className="text-xs text-slate-500">Leads</span>
          </div>
        </div>
        <ul className="max-h-48 min-w-32 flex-1 space-y-3 overflow-auto text-sm">
          {pipeline.map((stage, i) => (
            <li key={stage.id} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: ink(i) }} />
              <span className="truncate text-slate-600" title={stage.name}>{stage.name}</span>
              <strong className="ml-auto font-semibold tabular-nums">{stage.count}</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
