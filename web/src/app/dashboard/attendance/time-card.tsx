import { useEffect, useState } from 'react';
import type { AttendanceDay, AttendanceAction } from '@mergedialix/shared';
import { Icon } from '@/components/workspace-icons';
import { actions, clock, elapsed } from '@/lib/attendance';

const labels = {
  'check-in': 'Check in', 'check-out': 'Check out', 'start-break': 'Start break', 'end-break': 'End break',
};

export function TimeCard({ day, busy, change }: {
  day: AttendanceDay; busy: boolean; change: (action: AttendanceAction['action']) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setTick(0);
    if (!day.checkIn || day.checkOut) return;
    const start = performance.now();
    const timer = setInterval(() => setTick(Math.floor((performance.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [day]);
  const working = day.state === 'Working';
  const pause = day.state === 'On break';
  return <section className="rounded-2xl bg-linear-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-white/10"><Icon name="clock" /></span>
        <div><h2 className="font-semibold">My day · {day.date}</h2>
          <p className="text-sm text-blue-100">{day.state}{day.late && ' · Late arrival'}</p></div>
      </div>
      <div className="flex flex-wrap gap-2">
        {actions(day).map(action => <button key={action} disabled={busy} className="rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-60 last:not-first:bg-white/15 last:not-first:text-white"
          onClick={() => {
            if (action === 'check-out') setConfirm(true);
            else { setConfirm(false); change(action); }
          }}>{labels[action]}</button>)}
      </div>
    </div>
    {confirm && !day.checkOut && <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-white/10 p-3 text-sm">
      <p className="mr-auto">Finish today’s shift? You cannot check in again today.</p>
      <button disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
      <button className="rounded-lg bg-white px-3 py-2 font-semibold text-blue-900" disabled={busy}
        onClick={() => { setConfirm(false); change('check-out'); }}>Confirm check-out</button>
    </div>}
    <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-white/20 pt-4 md:grid-cols-4">
      {[
        ['Check-in', clock(day.checkIn)], ['Check-out', clock(day.checkOut)],
        ['Break time', elapsed((day.breakSeconds ?? 0) + (pause ? tick : 0))],
        ['Time worked', elapsed((day.workSeconds ?? 0) + (working ? tick : 0))],
      ].map(([label, value]) => <div key={label}><dt className="text-xs text-blue-100">{label}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd></div>)}
    </dl>
  </section>;
}
