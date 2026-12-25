'use client';

import type { LeadStatusResponse, TimelineEvent } from '@mergedialix/shared';
import { usePaged } from '@/lib/paged';

const styles = {
  assignment: { label: 'Assignment', color: 'bg-cyan-50 text-cyan-800', path: 'M3 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 9h6m-3-3 3 3-3 3' },
  call: { label: 'Call', color: 'bg-emerald-50 text-emerald-700', path: 'M4 3h4l2 5-3 2a15 15 0 0 0 7 7l2-3 5 2v4q0 2-3 1A19 19 0 0 1 3 6q-1-3 1-3Z' },
  note: { label: 'Note', color: 'bg-blue-50 text-blue-700', path: 'M4 4h16v12H9l-5 4ZM8 8h8M8 12h5' },
  task: { label: 'Task', color: 'bg-amber-50 text-amber-800', path: 'M4 4h16v16H4ZM8 12l3 3 5-6' },
  status: { label: 'Status', color: 'bg-violet-50 text-violet-700', path: 'M3 8h17l-4-4m5 12H4l4 4' },
};

const timestamp = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});

function details(event: TimelineEvent, statuses: LeadStatusResponse[]) {
  const status = (id: string) => statuses.find(item => item.id === id)?.name ?? 'Unknown status';
  switch (event.kind) {
    case 'assignment':
      return <>{event.previousOwner ? <>{event.previousOwner} → </> : 'Assigned to '}
        <strong>{event.owner}</strong>
        <span className="ml-2 text-xs text-slate-500">{event.method === 'round-robin' ? 'Round-robin' : 'Manual'}</span>
      </>;
    case 'status':
      return <>{status(event.from)} <span className="mx-1 text-violet-500">→</span> <strong>{status(event.to)}</strong></>;
    case 'note':
      return event.body;
    case 'task':
      return <>{event.title}<p className="mt-1 text-xs text-slate-500">
        <span className="capitalize">{event.status}</span> · Due {timestamp.format(new Date(event.dueAt))}
      </p></>;
    case 'call':
      return <><span className="capitalize">{event.direction}</span> call
        {event.durationSeconds > 0 && ` · ${Math.floor(event.durationSeconds / 60)}m ${event.durationSeconds % 60}s`}
        {event.note && <p className="mt-1 text-slate-600">{event.note}</p>}
      </>;
  }
}

export function LeadTimeline({ leadId, statuses }: { leadId: string; statuses: LeadStatusResponse[] }) {
  const feed = usePaged<TimelineEvent>(`/leads/${leadId}/timeline?limit=10`);
  return (
    <section aria-labelledby="timeline" className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div>
          <h2 id="timeline" className="font-semibold tracking-tight">Activity timeline</h2>
          <p className="mt-0.5 text-xs text-slate-500">Newest first · India Standard Time</p>
        </div>
        <button disabled={feed.busy} onClick={feed.reload}
          className="rounded-lg px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50">
          {feed.error ? 'Retry' : 'Refresh'}
        </button>
      </div>
      <div className="p-5 text-sm">
        <ol>
          {feed.items.map(event => {
            const style = styles[event.kind];
            return (
              <li key={event.kind + event.id} className="group relative flex gap-3 pb-6 last:pb-0">
                <span className="absolute bottom-0 left-4 top-8 w-px bg-slate-200 group-last:hidden" />
                <span className={`relative grid size-8 shrink-0 place-items-center rounded-full ${style.color}`}>
                  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d={style.path} />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-semibold">{style.label}</span>
                    <time className="text-xs tabular-nums text-slate-500" dateTime={event.at}>
                      {timestamp.format(new Date(event.at))}
                    </time>
                  </div>
                  <div className="mt-1 whitespace-pre-wrap break-words leading-6 text-slate-700">
                    {details(event, statuses)}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        {feed.error && <p role="alert" className="text-red-700">{feed.error}</p>}
        {feed.busy && <p role="status" className="text-slate-500">Loading activity…</p>}
        {!feed.busy && !feed.error && !feed.items.length && (
          <p className="py-4 text-center text-slate-500">No activity yet. Add a note or task below to get started.</p>
        )}
        {feed.cursor && (
          <button disabled={feed.busy} onClick={feed.more}
            className="mt-5 w-full rounded-lg bg-slate-50 py-2 font-medium text-blue-700 hover:bg-blue-50">
            Show older activity
          </button>
        )}
      </div>
    </section>
  );
}
