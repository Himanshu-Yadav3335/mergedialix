'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { canViewTeam, indiaDate, talkTime, teamActivityPath, type TeamActivity } from '@/lib/reports';
import { useUser } from '@/lib/user-context';

const button = 'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-40';

export default function TeamPage() {
  const user = useUser();
  const [date, setDate] = useState(indiaDate);
  const [cursors, setCursors] = useState<string[]>([]);

  if (!canViewTeam(user.role)) {
    return <p role="alert">Only managers and admins can view team activity.</p>;
  }

  const path = teamActivityPath(date, cursors.at(-1));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Team activity</h1>
          <p className="mt-1 text-sm text-slate-600">Daily totals by rep. Updates every 20 seconds.</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          Date (IST)
          <input type="date" className={button} value={date} onChange={event => {
            if (!event.target.value) return;
            setDate(event.target.value);
            setCursors([]);
          }} />
        </label>
      </div>
      <ActivityTable key={path} path={path} page={cursors.length + 1}
        previous={() => setCursors(cursors.slice(0, -1))}
        next={cursor => setCursors([...cursors, cursor])} />
    </>
  );
}

interface TableProps {
  path: string;
  page: number;
  previous: () => void;
  next: (cursor: string) => void;
}

function ActivityTable({ path, page, previous, next }: TableProps) {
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
    <section aria-label="Daily activity" className="mt-6 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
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
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-right tabular-nums">
              <caption className="sr-only">Team activity for {report.date} IST</caption>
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
  );
}
