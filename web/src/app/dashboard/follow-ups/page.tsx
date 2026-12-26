'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { alertTarget } from '@/lib/alerts';
import { Suspense, useEffect, useState } from 'react';
import type { CalendarCounts, TaskDueFilter } from '@mergedialix/shared';
import { FollowUpAgenda } from '@/components/follow-up-agenda';
import { apiFetch } from '@/lib/api';
import { istDay, monthGrid } from '@/lib/follow-ups';
import { errorText } from '@/lib/leads';

const tabs = ['today', 'upcoming', 'overdue'] as const;
const arrow = 'grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50';

export default function FollowUpsPage() {
  return <Suspense fallback={<p role="status">Loading follow-ups…</p>}><FollowUpRoute /></Suspense>;
}

function FollowUpRoute() {
  const params = useSearchParams();
  const taskId = alertTarget(params.get('taskId'));
  const overdue = params.get('due') === 'overdue';
  return <AgendaPage key={taskId || String(overdue)} taskId={taskId} overdue={overdue} />;
}

function AgendaPage({ taskId, overdue }: { taskId: string; overdue: boolean }) {
  const [now, setNow] = useState(() => new Date());
  const today = istDay(now);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [filter, setFilter] = useState<TaskDueFilter>(overdue ? 'overdue' : 'today');
  const [selected, setSelected] = useState('');
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const path = selected ? 'from=' + selected + '&to=' + selected : 'due=' + filter;

  function refresh(message = '') {
    setNotice(message);
    setNow(new Date());
    setRevision(value => value + 1);
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  if (taskId) return <section className="mx-auto max-w-2xl space-y-4">
    <Link href="/dashboard/follow-ups?due=overdue" className="text-sm font-medium text-blue-700 hover:underline">
      ← All overdue follow-ups
    </Link>
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
    <FollowUpAgenda key={revision} query={'due=overdue&taskId=' + taskId} now={now} changed={refresh}
      heading="Overdue follow-up" />
  </section>;

  function selectDay(day: string) {
    setSelected(day);
    setNotice('');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Follow-ups</h1>
          <p className="mt-1 text-sm text-slate-600">Pending tasks · India Standard Time</p>
        </div>
        <button onClick={() => refresh()}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium shadow-sm hover:text-blue-700">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" stroke="currentColor" strokeWidth="2" fill="none">
            <path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6" />
          </svg>
          Refresh
        </button>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
        <Calendar key={month + ':' + revision} month={month} today={today} selected={selected}
          choose={selectDay} navigate={key => { setMonth(key); selectDay(key + '-01'); }} />
        <section aria-label="Follow-up agenda" className="min-w-0 space-y-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1">
            {tabs.map(tab => (
              <button key={tab} aria-pressed={!selected && filter === tab}
                onClick={() => {
                  setFilter(tab);
                  selectDay('');
                  if (tab === 'today') setMonth(today.slice(0, 7));
                }}
                className="rounded-lg py-2 text-sm font-medium capitalize text-slate-600 hover:text-blue-700 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm">
                {tab}
              </button>
            ))}
          </div>
          {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
          <FollowUpAgenda key={path + ':' + revision} query={path} now={now} changed={refresh}
            heading={selected ? new Date(selected).toLocaleDateString('en-IN', {
              weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
            }) : { today: 'Remaining today', upcoming: 'From tomorrow', overdue: 'Past due' }[filter]} />
        </section>
      </div>
    </div>
  );
}

interface CalendarProps {
  month: string;
  today: string;
  selected: string;
  choose: (date: string) => void;
  navigate: (key: string) => void;
}

function Calendar({ month, today, selected, choose, navigate }: CalendarProps) {
  const { from, to, label, days, blanks } = monthGrid(month);
  const [counts, setCounts] = useState<CalendarCounts>();
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<CalendarCounts>('/tasks/calendar?from=' + from + '&to=' + to, { signal: controller.signal })
      .then(setCounts)
      .catch(err => { if (!controller.signal.aborted) setError(errorText(err)); });
    return () => controller.abort();
  }, [from, to]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Monthly calendar">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-semibold tracking-tight">{label}</h2>
        <div className="flex gap-2">
          {[-1, 1].map(offset => (
            <button key={offset} aria-label={offset < 0 ? 'Previous month' : 'Next month'}
              className={arrow} onClick={() => navigate(monthGrid(month, offset).key)}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d={offset < 0 ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} />
              </svg>
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-sm tabular-nums">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(day =>
          <span key={day} className="pb-2 text-xs font-medium text-slate-500">{day}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={i} />)}
        {days.map(day => {
          const count = counts?.[day] ?? 0;
          const active = selected === day;
          return (
            <button key={day} onClick={() => choose(day)} aria-pressed={active}
              aria-current={day === today ? 'date' : undefined}
              aria-label={day + (counts ? ', ' + count + ' pending' : '')}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl font-medium
                ${active ? 'bg-blue-700 text-white shadow-sm' : 'hover:bg-slate-100'}
                ${!active && day === today ? 'bg-blue-50 text-blue-800 ring-1 ring-inset ring-blue-300' : ''}`}>
              {Number(day.slice(-2))}
              <span className={`h-4 min-w-4 rounded-full px-1 text-[10px] font-semibold leading-4
                ${!count ? '' : active ? 'bg-white/20' : day < today ? 'bg-rose-100 text-rose-800' : 'bg-blue-100 text-blue-800'}`}>
                {count || ''}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 border-t border-slate-100 pt-4 text-xs text-slate-600">
        {error ? <p role="alert" className="text-rose-700">{error} Use Refresh to retry.</p>
          : counts ? <p>Select a date to see all pending tasks for that day.</p>
            : <p role="status">Loading daily counts…</p>}
      </div>
    </section>
  );
}
