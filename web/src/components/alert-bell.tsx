'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { WorkspaceAlerts } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { alertCount, alertTime, repAlertLink, taskAlertLink } from '@/lib/alerts';
import { useUser } from '@/lib/user-context';
import { Icon } from './workspace-icons';

const action = 'rounded-md px-2 py-1 text-sm font-medium text-blue-700 hover:bg-blue-50';
const row = 'flex items-center justify-between gap-3 rounded-xl p-3 hover:bg-slate-50 focus-visible:outline-blue-600';

export function AlertBell() {
  const user = useUser();
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [alerts, setAlerts] = useState<WorkspaceAlerts | null>(null);
  const [cursor, setCursor] = useState('');
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const refresh = () => setRevision(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const query = cursor ? '?afterRep=' + cursor : '';
        const data = await apiFetch<WorkspaceAlerts>('/reports/alerts' + query, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setAlerts(data);
        setFailed(false);
      } catch {
        if (controller.signal.aborted) return;
        setAlerts(null);
        setFailed(true);
      }
      setLoading(false);
      timer = window.setTimeout(load, 60_000);
    }
    void load();
    window.addEventListener('alerts-changed', refresh);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('alerts-changed', refresh);
    };
  }, [path, revision, cursor]);

  const count = alerts ? alertCount(alerts) : 0;
  const close = () => dialog.current?.close();
  function page(after: string) {
    setLoading(true);
    setCursor(after);
  }
  return <>
    <button aria-label={failed ? 'Alerts unavailable' : 'Alerts, ' + count + ' open'} aria-haspopup="dialog"
      className="relative grid size-10 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-blue-50 hover:text-blue-700"
      onClick={() => { refresh(); dialog.current?.showModal(); }}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2.3 2.3 0 0 0 4 0M12 2v1" />
      </svg>
      {(count > 0 || failed) && <span className="absolute -right-1 top-0 min-w-5 rounded-full bg-rose-600 px-1 text-center text-[11px] font-bold leading-5 text-white ring-2 ring-white">
        {failed ? '!' : count > 99 ? '99+' : count}
      </span>}
    </button>
    <dialog ref={dialog} aria-labelledby="alerts-title" onClose={() => setCursor('')}
      className="m-auto max-h-[88dvh] w-[min(30rem,94vw)] rounded-2xl bg-white text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/35">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-4">
        <div>
          <h2 id="alerts-title" className="text-lg font-semibold tracking-tight">Alerts</h2>
          {alerts && <p className="text-xs text-slate-500">Updated {alertTime.format(new Date(alerts.asOf))} IST</p>}
        </div>
        <button className={action + ' ml-auto'} aria-label="Refresh alerts" onClick={refresh}><Icon name="refresh" /></button>
        <button aria-label="Close alerts" onClick={close} className="size-9 rounded-full bg-slate-100 text-xl">×</button>
      </header>
      <div className="divide-y divide-slate-100 px-4">
        {failed ? <p role="alert" className="py-6 text-rose-800">Could not load alerts. <button className={action} onClick={refresh}>Retry</button></p>
          : !alerts ? <p role="status" className="py-6">Checking alerts…</p> : <>
          {!count && <p role="status" className="py-8 text-center font-medium text-teal-800">No open alerts</p>}
          {alerts.overdueCount > 0 && <section className="py-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-rose-800">Overdue follow-ups · {alerts.overdueCount}</h3>
              <Link className={action} onClick={close} href="/dashboard/follow-ups?due=overdue">View all</Link>
            </div>
            {alerts.overdue.map(task => <Link key={task.id} href={taskAlertLink(task.id)} onClick={close} className={row}>
              <div className="min-w-0">
                <p className="truncate font-medium">{task.title}</p>
                <p className="mt-1 text-xs text-slate-600">{task.assignee} · Due {alertTime.format(new Date(task.dueAt))} IST</p>
              </div>
              <Icon name="arrow" size={16} />
            </Link>)}
          </section>}
          {user.role !== 'rep' && <section className="py-4">
            {alerts.since && <h3 className="font-semibold text-amber-800">No outgoing calls logged · {alerts.inactiveCount}</h3>}
            <p className="my-2 text-xs leading-5 text-slate-600">Checks the last two hours on weekdays, 11 AM–6 PM IST. Delayed sync can affect results.</p>
            {alerts.inactive.map(rep => <Link key={rep.id} href={repAlertLink(rep.id)} onClick={close} className={row}>
              <span className="truncate font-medium">{rep.name}</span>
              <span className="shrink-0 text-xs font-medium text-blue-700">View activity →</span>
            </Link>)}
            <div className="flex justify-between">
              {cursor && <button className={action} disabled={loading} onClick={() => page('')}>First reps</button>}
              {alerts.nextRep && <button className={action + ' ml-auto'} disabled={loading}
                onClick={() => page(alerts.nextRep!)}>Next reps →</button>}
            </div>
          </section>}
        </>}
      </div>
    </dialog>
  </>;
}
