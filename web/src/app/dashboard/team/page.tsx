'use client';

import { useSearchParams } from 'next/navigation';
import { alertTarget } from '@/lib/alerts';
import { Suspense, useEffect, useRef, useState } from 'react';
import type { ReportFilters, UserResponse } from '@mergedialix/shared';
import { Icon } from '@/components/workspace-icons';
import { apiFetch, fetchCsv } from '@/lib/api';
import { directory } from '@/lib/members';
import {
  canViewTeam, dateRange, presets, reportExportPath, talkTime, teamActivityPath, type Preset, type TeamActivity,
} from '@/lib/reports';
import { useUser } from '@/lib/user-context';

const button = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-40';
const field = button + ' mt-1 block min-w-0 w-full text-slate-900';

export default function TeamPage() {
  const user = useUser();
  if (!canViewTeam(user.role)) {
    return <p role="alert">Only managers and admins can view team activity.</p>;
  }
  return <Suspense fallback={<p role="status">Loading team activity…</p>}>
    <ReportRoute admin={user.role === 'admin'} />
  </Suspense>;
}

function ReportRoute({ admin }: { admin: boolean }) {
  const id = alertTarget(useSearchParams().get('repId'));
  return <TeamReports key={id} admin={admin} initialRep={id} />;
}

function TeamReports({ admin, initialRep }: { admin: boolean; initialRep: string }) {
  const [preset, setPreset] = useState<Preset | 'Custom'>('Today');
  const [dates, setDates] = useState(() => dateRange('Today'));
  const startInput = useRef<HTMLInputElement>(null);
  const [managerId, setManager] = useState('');
  const [repId, setRep] = useState(initialRep);
  const [members, setMembers] = useState<UserResponse[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (preset === 'Custom') return;
    const timer = window.setInterval(() => {
      const next = dateRange(preset);
      setDates(current => current.to === next.to ? current : next);
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [preset]);

  useEffect(() => {
    const controller = new AbortController();
    directory(url => apiFetch(url, { signal: controller.signal })).then(rows => {
      if (!controller.signal.aborted) setMembers(rows.sort((a, b) => a.name.localeCompare(b.name)));
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  const reps = members.filter(m => m.role === 'rep' && (!managerId || m.managerId === managerId));
  const filters = { ...dates, managerId, repId };
  const valid = dates.from && dates.to && dates.from <= dates.to;
  return <div className="space-y-5">
    <header>
      <h1 className="text-2xl font-semibold tracking-tight">Team activity</h1>
      <p className="mt-1 text-sm text-slate-600">Calls and pending follow-ups by rep · India time (IST) · Updates every 20 seconds</p>
    </header>
    <section aria-label="Report filters" className="panel space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap gap-1.5">
        {[...presets, 'Custom' as const].map(choice => (
          <button key={choice} aria-pressed={preset === choice}
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 aria-pressed:bg-blue-600 aria-pressed:text-white"
            onClick={() => {
              setPreset(choice);
              if (choice === 'Custom') startInput.current?.focus();
              else setDates(dateRange(choice));
            }}>{choice}</button>
        ))}
      </div>
      <div className="grid gap-3 text-xs font-medium text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
        {(['from', 'to'] as const).map(key => (
          <label key={key} className="min-w-0">{key === 'from' ? 'From' : 'To'}
            <input ref={key === 'from' ? startInput : undefined} type="date" className={field} value={dates[key]} onChange={event => {
              setPreset('Custom');
              setDates({ ...dates, [key]: event.target.value });
            }} />
          </label>
        ))}
        {admin && <label className="min-w-0">Team
          <select className={field} value={managerId} onChange={e => { setManager(e.target.value); setRep(''); }}>
            <option value="">All teams</option>
            {members.filter(m => m.role === 'manager').map(m =>
              <option key={m.id} value={m.id}>{m.name}{!m.isActive && ' (inactive)'}</option>)}
          </select>
        </label>}
        <label className="min-w-0">{admin ? 'Sales rep' : 'Sales rep in your team'}
          <select className={field} value={repId} onChange={e => setRep(e.target.value)}>
            <option value="">All reps</option>
            {reps.map(m => <option key={m.id} value={m.id}>{m.name}{!m.isActive && ' (inactive)'}</option>)}
          </select>
        </label>
      </div>
      {failed && <p role="alert" className="text-sm text-amber-800">Member filters unavailable. Reload to try again.</p>}
    </section>
    {valid ? <Results key={teamActivityPath(filters)} filters={filters} /> :
      <p role="alert" className="text-sm text-red-700">Choose both dates with the start on or before the end.</p>}
  </div>;
}

function Results({ filters }: { filters: ReportFilters }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const path = teamActivityPath(filters, cursors.at(-1));
  return <ActivityTable key={path} filters={filters} path={path} page={cursors.length + 1}
    previous={() => setCursors(cursors.slice(0, -1))}
    next={cursor => setCursors([...cursors, cursor])} />;
}

function ExportButton({ filters }: { filters: ReportFilters }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download() {
    setBusy(true);
    setError('');
    try {
      const file = await fetchCsv(reportExportPath(filters));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = `team-${filters.from}-${filters.to}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export the report.');
    } finally {
      setBusy(false);
    }
  }
  return <div>
    <button disabled={busy} onClick={download} className={button + ' flex items-center gap-2 text-blue-700'}>
      <span><Icon name="import" size={16} /></span>
      {busy ? 'Exporting…' : 'Export CSV'}
    </button>
    {error && <p role="alert" className="mt-1 text-red-700">{error}</p>}
  </div>;
}

function Summary({ totals }: { totals: TeamActivity['totals'] }) {
  const metrics = [
    ['Calls made', totals.callsMade, 'phone', 'bg-blue-50 text-blue-700'],
    ['Connected', totals.connectedCalls, 'chart', 'bg-teal-50 text-teal-700'],
    ['Talk time', talkTime(totals.talkTimeSeconds), 'clock', 'bg-violet-50 text-violet-700'],
    ['Missed', totals.missedCalls, 'phone', 'bg-rose-50 text-rose-700'],
    ['Follow-ups due', totals.followUpsDue, 'calendar', 'bg-amber-50 text-amber-800'],
  ] as const;
  return <section aria-label="Report totals" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
    {metrics.map(([label, value, icon, tone]) => (
      <div key={label} className="panel p-4 last:col-span-2 md:last:col-span-1">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h2 className="text-sm font-medium text-slate-600">{label}</h2>
          <span className={'grid size-8 place-items-center rounded-lg ' + tone}><Icon name={icon} size={17} /></span>
        </div>
        <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">{value.toLocaleString('en-IN')}</p>
      </div>
    ))}
  </section>;
}

interface TableProps {
  filters: ReportFilters;
  path: string;
  page: number;
  previous: () => void;
  next: (cursor: string) => void;
}

function ActivityTable({ filters, path, page, previous, next }: TableProps) {
  const [report, setReport] = useState<TeamActivity | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const data = await apiFetch<TeamActivity>(path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setReport(data);
        setError('');
      } catch (err) {
        if (controller.signal.aborted) return;
        setReport(null);
        setError(err instanceof Error ? err.message : 'Could not load team activity.');
      }
      timer = window.setTimeout(load, 20_000);
    }
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [path, attempt]);

  const cursor = report?.nextCursor;
  return (
    <>
    {report?.totals && <Summary totals={report.totals} />}
    <section aria-label="Rep activity" className="panel min-w-0 overflow-hidden text-sm">
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-4 p-5 text-red-700">
          {error}
          <button className={button} onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry</button>
        </div>
      ) : !report ? (
        <p role="status" className="p-5">Loading team activity…</p>
      ) : !report.items.length ? (
        <p className="p-5">{page === 1 ? 'No reps on this team.' : 'No more reps.'}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <h2 className="font-semibold">Rep performance <span className="ml-1 text-slate-500">({report.repCount})</span></h2>
            <ExportButton filters={filters} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-right tabular-nums">
              <caption className="sr-only">Team activity for {report.date} to {report.to} IST</caption>
              <thead className="border-b border-slate-200 text-slate-600">
                <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-medium">
                  <th scope="col" className="text-left">Rep</th>
                  <th scope="col">Calls made</th>
                  <th scope="col">Connected</th>
                  <th scope="col">Talk time</th>
                  <th scope="col">Missed</th>
                  <th scope="col">Follow-ups due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.items.map(row => (
                  <tr key={row.repId} className="hover:bg-slate-50 [&>td]:px-4 [&>td]:py-3">
                    <th scope="row" className="sticky left-0 bg-white px-4 py-3 text-left font-medium">{row.name}</th>
                    <td>{row.callsMade}</td>
                    <td>{row.connectedCalls}</td>
                    <td>{talkTime(row.talkTimeSeconds)}</td>
                    <td>{row.missedCalls}</td>
                    <td className={row.followUpsDue ? 'font-semibold text-amber-800' : ''}>{row.followUpsDue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
            Connected counts outgoing calls with talk time. Talk time includes incoming calls. Only pending follow-ups are shown.
          </p>
        </>
      )}
      {(page > 1 || cursor) && (
        <nav aria-label="Team pages" className="flex items-center justify-between border-t border-slate-200 p-4">
          <button className={button} disabled={page === 1} onClick={previous}>Previous</button>
          Page {page}
          <button className={button} disabled={!cursor} onClick={() => cursor && next(cursor)}>Next</button>
        </nav>
      )}
    </section>
    </>
  );
}
