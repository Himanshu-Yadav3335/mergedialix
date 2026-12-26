'use client';

import { PipelineBoard } from '@/components/pipeline-board';
import { PipelineSettings } from '@/components/pipeline-settings';
import { applyMove, stageInk } from '@/lib/pipeline';
import { DeleteLeadDialog } from '@/components/delete-lead-dialog';
import { activeKeys, canDeleteLead, emptyFilters as EMPTY, leadListPath } from '@/lib/lead-filters';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { LeadListResponse, LeadResponse, StageColor } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { buttonClass, errorText, inputClass, useLeadOptions } from '@/lib/leads';
import { useUser } from '@/lib/user-context';

const labels = { name: 'Name', statusId: 'Status', ownerId: 'Owner', phone: 'Phone', source: 'Source', tag: 'Tag' };

function StageBadge({ name, index, color }: { name: string; index: number; color?: StageColor }) {
  const ink = stageInk(index, color);
  return <span className="inline-block max-w-full rounded-full px-2.5 py-1 text-xs font-medium"
    style={{ color: ink, backgroundColor: ink + '10' }}>{name}</span>;
}

export default function LeadsPage() {
  const user = useUser();
  const [board, setBoard] = useState(false);
  const [settings, setSettings] = useState(false);
  const [moving, setMoving] = useState(false);
  const { statuses, setStatuses, users, error: optionsError } = useLeadOptions();
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [leads, setLeads] = useState<LeadResponse[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [deleting, setDeleting] = useState<LeadResponse | null>(null);
  const [notice, setNotice] = useState('');
  const latest = useRef(0);

  const load = useCallback(
    async (after: string | null) => {
      const request = ++latest.current;
      if (!after) {
        setLeads([]);
        setCursor(null);
      }
      setBusy(true);
      setError('');
      try {
        const res = await apiFetch<LeadListResponse>(leadListPath(filters, after));
        if (request !== latest.current) return; // a newer search replaced this one
        setLeads((current) => (after ? [...current, ...res.items] : res.items));
        setCursor(res.nextCursor);
      } catch (err) {
        if (request !== latest.current) return;
        if (!after) {
          setLeads([]);
          setCursor(null);
        }
        setError(errorText(err));
      }
      setBusy(false);
    },
    [filters],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  const statusName = (id: string) => statuses.find((s) => s.id === id)?.name ?? '—';
  const ownerName = (id: string) =>
    id === user.id ? user.name : (users.find((u) => u.id === id)?.name ?? '—');
  const set = (key: keyof typeof EMPTY, value: string) => setDraft({ ...draft, [key]: value });

  const active = activeKeys(filters);

  function search(event: FormEvent) {
    event.preventDefault();
    setNotice('');
    setFilters({ ...draft });
  }

  function clear() {
    setDraft(EMPTY);
    setFilters({ ...EMPTY });
    setNotice('');
  }

  async function move(lead: LeadResponse, statusId: string) {
    if (moving || busy || lead.statusId === statusId) return;
    const request = latest.current;
    setMoving(true);
    setNotice('');
    setError('');
    try {
      const saved = await apiFetch<LeadResponse>('/leads/' + lead.id, {
        method: 'PATCH', body: JSON.stringify({ statusId }),
      });
      if (latest.current !== request) {
        void load(null);
        return;
      }
      setLeads(current => applyMove(current, saved, filters.statusId));
      setNotice(saved.name + ' moved to ' + statusName(saved.statusId) + '.');
      if (filters.statusId && leads.length === 1 && cursor) void load(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setMoving(false);
    }
  }

  function deleted(lead: LeadResponse) {
    setDeleting(null);
    setNotice(lead.name + ' was deleted.');
    setLeads(current => current.filter(item => item.id !== lead.id));
    if (leads.length === 1 && cursor) void load(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight">Leads</h1>
        <Link href="/dashboard/leads/import" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">
          Import CSV
        </Link>
        <Link href="/dashboard/leads/new" className={buttonClass}>+ New lead</Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Lead view" className="flex rounded-xl bg-slate-200/70 p-1">
          {['List', 'Board'].map(view => <button key={view} aria-pressed={board === (view === 'Board')}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm"
            disabled={moving} onClick={() => setBoard(view === 'Board')}>{view}</button>)}
        </div>
        {user.role === 'admin' && <button className="text-sm font-medium text-blue-700 hover:underline"
          disabled={moving || !statuses.length} onClick={() => setSettings(true)}>Pipeline settings</button>}
      </div>
      {settings && user.role === 'admin' && <PipelineSettings stages={statuses} close={() => setSettings(false)}
        saved={items => {
          setStatuses(items);
          setSettings(false);
          setNotice('Pipeline saved.');
        }} />}

      <form role="search" onSubmit={search} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-0 grow basis-full sm:basis-48">
            <svg aria-hidden="true" className="absolute left-3 top-3 size-4 text-slate-500" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
            </svg>
            <input type="search" maxLength={120} value={draft.name} onChange={e => set('name', e.target.value)}
              aria-label="Search by lead name" placeholder="Search by lead name"
              className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-blue-600" />
          </label>
          <button type="button" aria-expanded={expanded} aria-controls="advanced-filters"
            className="flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 aria-expanded:bg-slate-100"
            onClick={() => setExpanded(!expanded)}>
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" stroke="currentColor" strokeWidth="1.6" fill="none">
              <path d="M2 6h5m4 0h7M2 14h9m4 0h3" /><circle cx="9" cy="6" r="2" /><circle cx="13" cy="14" r="2" />
            </svg>
            Filters
          </button>
          <button type="submit" className={buttonClass}>Search</button>
        </div>
        <div id="advanced-filters" hidden={!expanded}>
          <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-sm font-medium sm:grid-cols-2 lg:grid-cols-3">
            <label>Status
              <select className={inputClass + ' mt-1 font-normal'} value={draft.statusId} onChange={e => set('statusId', e.target.value)}>
                <option value="">All statuses</option>
                {statuses.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            {user.role !== 'rep' && (
              <label>Owner
                <select className={inputClass + ' mt-1 font-normal'} value={draft.ownerId} onChange={e => set('ownerId', e.target.value)}>
                  <option value="">All owners</option>
                  {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </label>
            )}
            {(['phone', 'source', 'tag'] as const).map(key => (
              <label key={key}>{labels[key]}
                <input className={inputClass + ' mt-1 font-normal'} value={draft[key]}
                  placeholder={key === 'phone' ? 'Full phone number' : 'Exact match'}
                  onChange={e => set(key, e.target.value)} />
              </label>
            ))}
          </div>
        </div>
        {active.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {active.map(key => {
              const value = filters[key];
              const text = key === 'ownerId' ? ownerName(value) : key === 'statusId' ? statusName(value) : value.trim();
              return (
                <button key={key} type="button" aria-label={'Remove ' + labels[key] + ' filter'}
                  className="flex max-w-full items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100"
                  onClick={() => { set(key, ''); setFilters({ ...filters, [key]: '' }); }}>
                  <span className="truncate">{labels[key]} · {text}</span> ×
                </button>
              );
            })}
            <button type="button" className="p-1 text-sm font-medium text-slate-600 hover:underline" onClick={clear}>Clear all</button>
          </div>
        )}
      </form>

      {notice && <p role="status" className="break-words rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
      {(error || optionsError) && <p role="alert" className="text-sm text-rose-700">{error || optionsError}</p>}
      {busy && !leads.length && (
        <div role="status" className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 motion-safe:animate-pulse">
          <span className="sr-only">Loading leads…</span>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="flex items-center gap-4">
              <div className="size-9 rounded-full bg-slate-100" />
              <div className="h-4 w-1/3 rounded bg-slate-100" />
              <div className="ml-auto h-4 w-1/5 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      )}
      {!busy && !error && !leads.length && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="font-semibold">{active.length ? 'No matching leads' : 'No leads yet'}</h2>
          {active.length ? (
            <button className="mt-2 text-sm font-medium text-blue-700 hover:underline" onClick={clear}>Clear filters and show all leads</button>
          ) : <Link className="mt-2 inline-block text-sm text-blue-700 hover:underline" href="/dashboard/leads/new">Create a lead</Link>}
        </div>
      )}
      {board && !statuses.length && <p role="status" className="text-sm text-slate-600">No pipeline stages available yet.</p>}
      {board && !!statuses.length && (leads.length > 0 || (!busy && !error)) && (
        <PipelineBoard stages={statuses} leads={leads} ownerName={ownerName}
          move={move} disabled={moving || busy} more={!!cursor} />
      )}
      {!board && !!leads.length && (
        <div className="md:overflow-hidden md:rounded-2xl md:border md:border-slate-200 md:bg-white md:shadow-sm">
          <table className="block w-full text-left text-sm md:table md:table-fixed">
            <caption className="sr-only">Leads matching the current filters</caption>
            <thead className="hidden border-b border-slate-200 bg-slate-50 text-xs text-slate-600 md:table-header-group">
              <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-medium">
                <th className="w-[30%]">Lead</th><th>Status</th><th>Owner</th><th>Source</th><th className="w-36 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="block space-y-3 md:table-row-group md:divide-y md:divide-slate-100 md:space-y-0">
              {leads.map(lead => (
                <tr key={lead.id} className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:bg-slate-50 md:table-row md:border-0 [&>td]:min-w-0 [&>td]:break-words md:[&>td]:p-4">
                  <td className="col-span-2">
                    <div className="flex items-center gap-3">
                      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-50 font-semibold uppercase text-indigo-700">
                        {lead.name.slice(0, 1)}
                      </span>
                      <div className="min-w-0">
                        <Link href={'/dashboard/leads/' + lead.id} className="font-semibold text-slate-900 hover:text-blue-700 hover:underline">{lead.name}</Link>
                        <p className="mt-0.5 text-xs tabular-nums text-slate-500">{lead.phone}</p>
                      </div>
                    </div>
                  </td>
                  <td className="col-span-2">
                    <StageBadge name={statusName(lead.statusId)} index={statuses.findIndex(s => s.id === lead.statusId)}
                      color={statuses.find(s => s.id === lead.statusId)?.color} />
                  </td>
                  <td><span className="block text-xs text-slate-500 md:hidden">Owner</span>{ownerName(lead.ownerId)}</td>
                  <td><span className="block text-xs text-slate-500 md:hidden">Source</span>{lead.source ?? '—'}</td>
                  <td className="col-span-2 border-t border-slate-100 pt-2 md:border-0">
                    <div className="flex justify-end gap-4 font-medium">
                      <Link href={'/dashboard/leads/' + lead.id + '/edit'} aria-label={'Edit ' + lead.name}
                        className="py-2 text-blue-700 hover:underline">Edit</Link>
                      {canDeleteLead(user.role) && (
                        <button className="py-2 text-rose-700 hover:underline disabled:opacity-50"
                          disabled={busy} aria-label={'Delete ' + lead.name} onClick={() => setDeleting(lead)}>Delete</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cursor && (
        <button disabled={busy || moving} className="w-full rounded-lg border border-slate-200 bg-white py-3 text-sm font-medium text-blue-700"
          onClick={() => void load(cursor)}>{busy ? 'Loading…' : 'Load more leads'}</button>
      )}
      {deleting && canDeleteLead(user.role) && (
        <DeleteLeadDialog lead={deleting} cancel={() => setDeleting(null)} deleted={() => deleted(deleting)} />
      )}
    </div>
  );
}
