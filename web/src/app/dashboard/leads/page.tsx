'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { LeadListResponse, LeadResponse } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { buttonClass, errorText, inputClass, useLeadOptions } from '@/lib/leads';
import { useUser } from '@/lib/user-context';

const EMPTY = { statusId: '', ownerId: '', source: '', tag: '', phone: '' };

export default function LeadsPage() {
  const user = useUser();
  const { statuses, users, error: optionsError } = useLeadOptions();
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [leads, setLeads] = useState<LeadResponse[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const latest = useRef(0);

  const load = useCallback(
    async (after: string | null) => {
      const request = ++latest.current;
      const params = new URLSearchParams({ limit: '20' });
      for (const [key, value] of Object.entries(filters)) {
        if (value.trim()) params.set(key, value.trim());
      }
      if (after) params.set('cursor', after);
      setBusy(true);
      setError('');
      try {
        const res = await apiFetch<LeadListResponse>(`/leads?${params}`);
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

  function search(event: FormEvent) {
    event.preventDefault();
    setFilters({ ...draft });
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Leads</h1>
        <Link href="/dashboard/leads/import" className="ml-auto rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">
          Import CSV
        </Link>
        <Link href="/dashboard/leads/new" className={buttonClass}>
          New lead
        </Link>
      </div>

      <form onSubmit={search} className="mt-4 grid gap-2 sm:grid-cols-3">
        <select aria-label="Status" className={inputClass} value={draft.statusId} onChange={(e) => set('statusId', e.target.value)}>
          <option value="">All statuses</option>
          {statuses.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        {user.role !== 'rep' && (
          <select aria-label="Owner" className={inputClass} value={draft.ownerId} onChange={(e) => set('ownerId', e.target.value)}>
            <option value="">All owners</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        )}
        <input className={inputClass} placeholder="Source (exact)" value={draft.source} onChange={(e) => set('source', e.target.value)} />
        <input className={inputClass} placeholder="Tag (exact)" value={draft.tag} onChange={(e) => set('tag', e.target.value)} />
        <input className={inputClass} placeholder="Phone (full number)" value={draft.phone} onChange={(e) => set('phone', e.target.value)} />
        <div className="flex gap-3">
          <button type="submit" className={buttonClass}>Search</button>
          <button type="button" className="text-sm text-blue-600" onClick={() => { setDraft(EMPTY); setFilters({ ...EMPTY }); }}>
            Clear
          </button>
        </div>
      </form>

      {(error || optionsError) && (
        <p role="alert" className="mt-3 text-sm text-red-600">{error || optionsError}</p>
      )}

      <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-slate-600">
            <tr>
              {['Name', 'Phone', 'Status', 'Owner', 'Source', ''].map((h) => (
                <th key={h} className="px-3 py-2 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {leads.map((lead) => (
              <tr key={lead.id} className="border-b border-slate-100">
                <td className="px-3 py-2">
                  <Link href={`/dashboard/leads/${lead.id}`} className="text-blue-600 hover:underline">{lead.name}</Link>
                </td>
                <td className="px-3 py-2">{lead.phone}</td>
                <td className="px-3 py-2">{statusName(lead.statusId)}</td>
                <td className="px-3 py-2">{ownerName(lead.ownerId)}</td>
                <td className="px-3 py-2">{lead.source ?? '—'}</td>
                <td className="px-3 py-2">
                  <Link href={`/dashboard/leads/${lead.id}/edit`} className="text-blue-600 hover:underline">Edit</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!busy && !error && leads.length === 0 && (
          <p className="p-4 text-sm text-slate-600">No leads found.</p>
        )}
      </div>

      {busy && <p className="mt-3 text-sm text-slate-600">Loading…</p>}
      {!busy && cursor && (
        <button className={`${buttonClass} mt-3`} onClick={() => void load(cursor)}>Load more</button>
      )}
    </>
  );
}
