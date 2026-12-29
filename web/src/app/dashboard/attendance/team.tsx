import type { AttendanceTeam } from '@mergedialix/shared';
import { clock, elapsed } from '@/lib/attendance';

export function Team({ report, date, previous, next, select }: {
  report: AttendanceTeam; date: string; previous?: () => void; next: (cursor: string) => void; select: (id: string) => void;
}) {
  const { totals, nextCursor } = report;
  return <section className="panel min-w-0 overflow-hidden">
    <div className="p-4 sm:p-5">
      <h2 className="font-semibold">Team attendance · {date}</h2>
      <p className="mt-1 text-sm text-slate-600">Select a name to see their calendar. Late arrivals count as present.</p>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Present', totals.present, 'bg-emerald-50 text-emerald-900'],
          ['Late', totals.late, 'bg-amber-50 text-amber-900'],
          ['Absent', totals.absent, 'bg-rose-50 text-rose-900'],
          ['On break', totals.onBreak, 'bg-blue-50 text-blue-900'],
        ].map(([label, count, style]) => <div className={'rounded-xl p-3 ' + style} key={label}>
          <dt className="text-xs">{label}</dt><dd className="text-xl font-semibold">{count}</dd></div>)}
      </dl>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm whitespace-nowrap tabular-nums">
        <thead className="bg-slate-50 text-xs text-slate-600"><tr>{['Employee','Status','In','Out','Break','Worked'].map(col =>
          <th className="px-3 py-3 font-medium" key={col} scope="col">{col}</th>)}</tr></thead>
        <tbody>{report.items.map(({ id, name, day }) => <tr key={id} className="border-t border-slate-100">
          <th scope="row" className="px-3 py-4 font-semibold text-blue-700"><button className="max-w-44 truncate hover:underline"
            title={name} onClick={() => select(id)}>{name}</button></th>
          <td className="px-3">{day.state}{day.late && <span className="text-amber-800"> · Late</span>}</td>
          {[clock(day.checkIn), clock(day.checkOut), elapsed(day.breakSeconds), elapsed(day.workSeconds)].map((v,i) =>
            <td className="px-3" key={i}>{v}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {!report.items.length && <p className="p-5 text-sm text-slate-600">No employees match this selection.</p>}
    <div className="flex items-center gap-4 border-t border-slate-100 p-4 text-sm">
      <span className="mr-auto text-slate-500">Employees · {totals.employees}</span>
      {previous && <button className="text-blue-700" onClick={previous}>Previous</button>}
      {nextCursor && <button className="text-blue-700" onClick={() => next(nextCursor)}>Next</button>}
    </div>
  </section>;
}
