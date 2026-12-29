import { useEffect, useRef, useState } from 'react';
import type { AnalyticsQuery, SalesAnalytics } from '@mergedialix/shared';
import { average, percent } from '@/lib/analytics';

const short = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dateLabel = (date: string) => short.format(new Date(date));
const heading = 'font-semibold tracking-tight text-lg';
const caption = 'mt-1 text-sm text-slate-600';
type Props = { report: SalesAnalytics; interval: AnalyticsQuery['interval'] };

export function SalesResults({ report, interval }: Props) {
  const { trend, stages, leaders, stageId, totals } = report;
  const [calls, setCalls] = useState(false);
  const [index, setIndex] = useState(trend.length - 1);
  const bars = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bars.current) bars.current.scrollLeft = bars.current.scrollWidth;
  }, [trend]);
  const first = calls ? 'outgoing' : 'leads';
  const second = calls ? 'connected' : 'converted';
  const secondLabel = calls ? 'Connected' : 'Converted';
  const showSecond = calls || !!stageId;
  const max = Math.max(1, ...trend.map(row => row[first]));
  const point = trend[index]!;
  const target = stages.find(stage => stage.id === stageId);
  return <>
    <div className="grid gap-5 xl:grid-cols-[1.8fr_1fr]">
      <section className="panel min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={heading}>Performance trend</h2>
          <div className="flex rounded-lg bg-slate-100 p-1">
            {['Leads', 'Calls'].map((name, i) => <button key={name} aria-pressed={calls === Boolean(i)}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm"
              onClick={() => setCalls(Boolean(i))}>{name}</button>)}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4 text-sm tabular-nums" aria-live="polite">
          <strong>{dateLabel(point.date)}</strong>
          <span className="text-blue-700">● {calls ? 'Outgoing' : 'Created'} {point[first]}</span>
          {showSecond && <span className="text-teal-700">● {secondLabel} {point[second]}</span>}
          {calls && <span>Missed {point.missed}</span>}
        </div>
        <div ref={bars} className="mt-4 flex gap-0.5 overflow-x-auto pb-2" role="group" aria-label="Select a period for details">
          {trend.map((row, i) => <button key={row.date} aria-pressed={index === i}
            aria-label={row.date + ', ' + row[first] + ' ' + first + (showSecond ? ', ' + row[second] + ' ' + secondLabel : '')}
            onFocus={() => setIndex(i)} onClick={() => setIndex(i)} onMouseEnter={() => setIndex(i)}
            className="flex min-w-7 flex-1 flex-col items-center rounded-md pt-1 outline-offset-[-3px] hover:bg-slate-50 aria-pressed:bg-blue-50 sm:min-w-4">
            <span className="flex h-40 w-full items-end justify-center gap-px border-b border-slate-200">
              <span className="w-[38%] max-w-8 rounded-t-sm bg-blue-600" style={{ height: 100 * row[first] / max + '%' }}/>
              {showSecond && <span className="w-[38%] max-w-8 rounded-t-sm bg-teal-500" style={{ height: 100 * row[second] / max + '%' }}/>}
            </span>
            <span className="h-10 pt-1 text-[10px] leading-tight text-slate-600">
              {(trend.length <= 12 || i % 4 === 0) && dateLabel(row.date).split(' ').map(part => <span key={part} className="block">{part}</span>)}
            </span>
          </button>)}
        </div>
        <p className={caption}>Select a bar for details. {interval === 'week' ? 'Weeks begin Monday. ' : ''}
          {interval !== 'day' && 'Labels show the first included day.'}</p>
      </section>
      <section className="panel min-w-0 p-4 sm:p-5">
        <h2 className={heading}>Lead funnel</h2>
        <p className={caption}>Current stage of leads created in this period, by current owner.</p>
        <ul className="mt-5 max-h-64 space-y-4 overflow-y-auto pr-1">
          {stages.map(stage => <li key={stage.id}>
            <div className="mb-1.5 flex justify-between gap-2 text-sm">
              <span className="truncate" title={stage.name}>{stage.name}</span>
              <span className="shrink-0 tabular-nums">{stage.count} <span className="text-slate-500">· {percent(stage.count, totals.leads)}</span></span>
            </div>
            <div className="h-2 rounded-full bg-slate-100"><div className={'h-full rounded-full ' + (stage.id === stageId ? 'bg-teal-500' : 'bg-blue-500')}
              style={{ width: 100 * stage.count / (totals.leads || 1) + '%' }}/></div>
          </li>)}
        </ul>
        {!stages.length && <p className={caption}>No pipeline stages configured.</p>}
        {target && <p className="mt-4 text-xs text-teal-800 wrap-anywhere">Conversion stage · {target.name}</p>}
      </section>
    </div>
    <section className="panel min-w-0 overflow-hidden">
      <div className="p-5">
        <h2 className={heading}>Rep leaderboard</h2>
        <p className={caption}>{report.repCount > 10 && 'Top 10 shown. Export for all reps. '}
          {target ? 'Ranked by conversions, then connected outgoing calls.' : 'Ranked by connected outgoing calls.'}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-right text-sm whitespace-nowrap tabular-nums">
          <thead className="bg-slate-50 text-xs text-slate-600"><tr>
            {['Rank','Sales rep','Leads','Converted','Conversion','Outgoing','Connected','Missed','Avg. connected'].map(label =>
              <th scope="col" className="px-4 py-3 font-semibold nth-2:text-left" key={label}>{label}</th>)}
          </tr></thead>
          <tbody>{leaders.map((row, i) => <tr className="border-t border-slate-100 hover:bg-slate-50" key={row.id}>
            <td className="px-4 py-4 text-slate-500">{i + 1}</td>
            <th scope="row" className="px-4 text-left font-medium">{row.name}</th>
            {[row.leads, stageId ? row.converted : '—', stageId ? percent(row.converted, row.leads) : '—',
              row.outgoing, row.connected, row.missed, average(row)].map((value, j) =>
              <td className="px-4" key={j}>{value}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {!leaders.length && <p className="p-5 text-sm text-slate-600">No reps match these filters.</p>}
    </section>
  </>;
}
