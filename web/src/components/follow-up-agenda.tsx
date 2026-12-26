'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { TaskResponse } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { dueInstant, istInput, taskTiming } from '@/lib/follow-ups';
import { buttonClass, errorText, inputClass } from '@/lib/leads';
import { usePaged } from '@/lib/paged';

const timestamp = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const badges = {
  overdue: 'bg-rose-50 text-rose-800',
  today: 'bg-amber-50 text-amber-900',
  upcoming: 'bg-blue-50 text-blue-800',
};

interface AgendaProps {
  query: string;
  heading: string;
  now: Date;
  changed: (notice: string) => void;
}

export function FollowUpAgenda({ query, heading, now, changed }: AgendaProps) {
  const { items, error, busy, cursor, more, reload } = usePaged<TaskResponse>('/tasks?limit=20&' + query);
  const [editing, setEditing] = useState('');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState('');
  const [failure, setFailure] = useState('');

  async function save(id: string, reschedule: boolean) {
    setSaving(id);
    setFailure('');
    try {
      if (reschedule) {
        await apiFetch('/tasks/' + id, {
          method: 'PATCH', body: JSON.stringify({ dueAt: dueInstant(value) }),
        });
      } else {
        await apiFetch('/tasks/' + id + '/complete', { method: 'POST' });
      }
      window.dispatchEvent(new Event('alerts-changed'));
      changed(reschedule ? 'Follow-up rescheduled.' : 'Follow-up completed.');
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setSaving('');
    }
  }

  return (
    <>
      <h2 className="text-lg font-semibold tracking-tight">{heading}</h2>
      {failure && <p role="alert" className="text-sm text-rose-700">{failure}</p>}
      {!busy && !error && !items.length && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
            className="mx-auto mb-4 size-12 rounded-full bg-emerald-50 p-3 text-emerald-700">
            <path d="m4 12 5 5L20 6" />
          </svg>
          <p className="font-medium">No pending follow-ups here</p>
          <Link href="/dashboard/leads" className="mt-2 inline-block text-sm font-medium text-blue-700 hover:underline">
            Open a lead to add a task →
          </Link>
        </div>
      )}
      <ul className="space-y-3">
        {items.map(task => {
          const timing = taskTiming(task.dueAt, now);
          return (
            <li key={task.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2.5 py-1 font-semibold capitalize ${badges[timing]}`}>{timing}</span>
                <time className="font-medium tabular-nums text-slate-600" dateTime={task.dueAt}>
                  {timestamp.format(new Date(task.dueAt))}
                </time>
              </div>
              <h3 className="mt-3 break-words font-semibold">{task.title}</h3>
              {task.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600">{task.note}</p>}
              {editing === task.id ? (
                <form className="mt-4 flex flex-wrap items-end gap-3 text-sm" onSubmit={event => {
                  event.preventDefault();
                  void save(task.id, true);
                }}>
                  <label className="min-w-0 flex-1 basis-52 font-medium">
                    New due time (IST)
                    <input type="datetime-local" required value={value} className={inputClass + ' mt-1'}
                      disabled={!!saving} onChange={event => setValue(event.target.value)} />
                  </label>
                  <button type="button" className="py-2 text-slate-600" disabled={!!saving}
                    onClick={() => { setEditing(''); setFailure(''); }}>Cancel</button>
                  <button className={buttonClass} disabled={!!saving}>{saving ? 'Saving…' : 'Save'}</button>
                </form>
              ) : (
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-sm font-medium">
                  <Link className="mr-auto text-blue-700 hover:underline" href={'/dashboard/leads/' + task.leadId}>Open lead ↗</Link>
                  <button className="py-2 text-slate-600 hover:text-blue-700" disabled={!!saving} onClick={() => {
                    setFailure('');
                    setEditing(task.id);
                    setValue(istInput(new Date(task.dueAt)));
                  }}>Reschedule</button>
                  <button className={buttonClass} disabled={!!saving} onClick={() => void save(task.id, false)}>
                    {saving === task.id ? 'Saving…' : 'Complete'}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {busy && <p role="status" className="rounded-xl bg-white p-5 text-sm text-slate-600">Loading follow-ups…</p>}
      {error && <p role="alert" className="text-sm text-rose-700">{error}{' '}
        <button className="underline" disabled={busy} onClick={cursor ? more : reload}>Retry</button>
      </p>}
      {cursor && !error && (
        <button className="w-full rounded-lg border border-slate-200 bg-white py-3 text-sm font-medium text-blue-700"
          disabled={busy} onClick={more}>Show more follow-ups</button>
      )}
    </>
  );
}
