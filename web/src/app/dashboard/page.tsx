'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DashboardSummary } from '@mergedialix/shared';
import { CallChart, PipelineChart } from '@/components/dashboard-charts';
import { Icon } from '@/components/workspace-icons';
import { apiFetch } from '@/lib/api';
import { useUser } from '@/lib/user-context';
import { istDay } from '@/lib/follow-ups';

const taskDate = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
});

export default function DashboardPage() {
  const user = useUser();
  const [summary, setSummary] = useState<DashboardSummary>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const data = await apiFetch<DashboardSummary>('/reports/dashboard', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setSummary(data);
        setError('');
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Dashboard unavailable');
      }
      setLoading(false);
      timer = window.setTimeout(load, 20_000);
    }
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [refresh]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Sales overview</h1>
          <p className="mt-1 text-sm text-slate-500">
            {{ admin: 'Company', manager: 'Team', rep: 'Personal' }[user.role]} activity
            {summary && ' · ' + taskDate.format(new Date(summary.asOf)) + ' IST'}
          </p>
        </div>
        <div className="flex gap-2">
          <button aria-label="Refresh dashboard" title="Refresh dashboard" disabled={loading}
            onClick={() => { setLoading(true); setRefresh(value => value + 1); }}
            className="panel grid size-10 place-items-center rounded-lg text-slate-600 hover:text-blue-700">
            <Icon name="refresh" />
          </button>
          <Link href="/dashboard/leads/new" className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">
            <Icon name="plus" size={16} />New lead
          </Link>
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">
        {error} {summary && 'Showing the last successful update.'} Use Refresh to retry.
      </p>}
      {!summary && loading && <p role="status" className="panel p-8 text-slate-500">Loading activity…</p>}
      {summary && <Overview data={summary} />}
    </div>
  );
}

function Overview({ data }: { data: DashboardSummary }) {
  const today = data.activity.at(-1)!;
  const total = data.pipeline.reduce((sum, stage) => sum + stage.count, 0);
  const cards = [
    ['Total leads', total, 'leads', 'bg-blue-50 text-blue-700', 'All statuses'],
    ['Calls made', today.made, 'phone', 'bg-teal-50 text-teal-700', today.connected + ' connected today'],
    ['Due today', data.remainingToday, 'calendar', 'bg-violet-50 text-violet-700', 'Remaining follow-ups'],
    ['Overdue', data.overdue, 'clock', 'bg-rose-50 text-rose-700', 'Past the due time'],
  ] as const;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {cards.map(([label, value, icon, tone, description]) => (
          <section key={label} className="panel p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-sm font-medium text-slate-600">{label}</h2>
              <span className={'grid size-8 place-items-center rounded-lg sm:size-9 ' + tone}><Icon name={icon} /></span>
            </div>
            <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value.toLocaleString('en-IN')}</p>
            <p className="mt-2 text-xs text-slate-500">{description}</p>
          </section>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.45fr_1fr]">
        <CallChart activity={data.activity} />
        <PipelineChart pipeline={data.pipeline} total={total} />
      </div>
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-5 sm:px-6">
          <h2 className="font-semibold tracking-tight">Upcoming follow-ups</h2>
          <Link className="flex items-center gap-2 text-sm font-medium text-blue-700 hover:underline" href="/dashboard/follow-ups">
            View calendar <Icon name="arrow" size={16} />
          </Link>
        </div>
        {!data.nextTasks.length && <p className="px-6 pb-6 text-sm text-slate-500">No upcoming tasks scheduled.</p>}
        <ul>
          {data.nextTasks.map(task => {
            const instant = new Date(task.dueAt);
            const isToday = istDay(instant) === today.date;
            return (
              <li key={task.id} className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-5 py-4 text-sm sm:px-6">
                <span className="text-slate-400"><Icon name="clock" size={17} /></span>
                <span className="min-w-0 flex-1 basis-40 break-words font-medium">{task.title}</span>
                <time className="text-xs text-slate-600 tabular-nums sm:text-sm" dateTime={task.dueAt}>{taskDate.format(instant)}</time>
                <span className={'w-20 rounded-full py-1 text-center text-xs font-medium ' +
                  (isToday ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-700')}>{isToday ? 'Today' : 'Upcoming'}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
