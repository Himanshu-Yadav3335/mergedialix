import type { AttendanceDay, AttendanceMonth } from '@mergedialix/shared';
import { clock, elapsed, monthTotals } from '@/lib/attendance';
import { monthGrid } from '@/lib/follow-ups';

function tone(day: AttendanceDay) {
  if (day.state === 'Incomplete') return 'bg-violet-100 text-violet-900';
  if (day.late) return 'bg-amber-100 text-amber-900';
  if (day.checkIn) return 'bg-emerald-100 text-emerald-900';
  if (day.state === 'Absent') return 'bg-rose-100 text-rose-900';
  return day.state === 'Off' ? 'bg-slate-100 text-slate-500' : 'text-slate-700';
}

export function Calendar({ report, date, select }: {
  report: AttendanceMonth; date: string; select: (date: string) => void;
}) {
  const month = date.slice(0, 7);
  const grid = monthGrid(month);
  const summary = monthTotals(report.days);
  const day = report.days.find(row => row.date === date);
  return <section className="panel min-w-0 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold wrap-anywhere">{report.employee.name} · {grid.label}</h2>
      <div className="flex gap-2">{[-1,1].map(step => {
        const target = monthGrid(month, step).from;
        return <button key={step} aria-label={step < 0 ? 'Previous month' : 'Next month'}
          disabled={target < '1900-01-01' || target > '2199-12-31'} onClick={() => select(target)}
          className="size-9 rounded-lg border border-slate-200 text-lg hover:bg-slate-50">{step < 0 ? '‹' : '›'}</button>;
      })}</div>
    </div>
    <p className="mt-2 text-sm text-slate-600">{summary.present} present · {summary.late} late · {summary.absent} absent · {elapsed(summary.work)} worked</p>
    <div className="mt-4 grid grid-cols-7 gap-1 text-center text-sm">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => <span className="py-2 text-xs text-slate-500" key={day}>{day}</span>)}
      {Array.from({ length: grid.blanks }, (_, i) => <span key={i}/>)}
      {report.days.map(row => <button key={row.date} aria-pressed={date === row.date}
        title={row.state} aria-label={row.date + ' ' + row.state + (row.late ? ', late' : '')}
        className={'h-10 rounded-lg font-medium hover:ring-1 aria-pressed:ring-2 aria-pressed:ring-blue-600 ' + tone(row)}
        onClick={() => select(row.date)}>{Number(row.date.slice(-2))}</button>)}
    </div>
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {['Present','Late','Absent','Incomplete','Off'].map((label, i) => <span key={label}>
        <span className={['text-emerald-600','text-amber-600','text-rose-600','text-violet-600','text-slate-400'][i]}>● </span>{label}</span>)}
    </div>
    {day && <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm">
      <h3 className="font-semibold">{date} · {day.state}{day.late && ' · Late'}</h3>
      <p className="mt-1 text-slate-600">In {clock(day.checkIn)} · Out {clock(day.checkOut)}</p>
      <p className="text-slate-600">Break {elapsed(day.breakSeconds)} · Worked {elapsed(day.workSeconds)}</p>
    </div>}
    {summary.incomplete > 0 && <p className="mt-3 text-xs text-violet-800">Days missing a check-out are excluded from worked hours.</p>}
  </section>;
}
