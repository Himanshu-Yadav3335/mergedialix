'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { DeleteLeadDialog } from '@/components/delete-lead-dialog';
import { canDeleteLead } from '@/lib/lead-filters';
import { useEffect, useState } from 'react';
import type { LeadResponse } from '@mergedialix/shared';
import { LeadNotes } from '@/components/lead-notes';
import { LeadTimeline } from '@/components/lead-timeline';
import { LeadTasks } from '@/components/lead-tasks';
import { apiFetch } from '@/lib/api';
import { buttonClass, errorText, inputClass, useLeadOptions } from '@/lib/leads';
import { useUser } from '@/lib/user-context';

export default function LeadDetailPage() {
  const id = encodeURIComponent(useParams<{ id: string }>().id);
  const user = useUser();
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { statuses, users, error: optionsError } = useLeadOptions();
  const [lead, setLead] = useState<LeadResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const refreshTimeline = () => setRevision(value => value + 1);

  useEffect(() => {
    apiFetch<LeadResponse>(`/leads/${id}`)
      .then(setLead)
      .catch((err) => setError(errorText(err)));
  }, [id]);

  async function assign(ownerId: string) {
    setBusy(true);
    setError('');
    try {
      setLead(await apiFetch<LeadResponse>(`/leads/${id}/assign`, { method: 'POST', body: JSON.stringify({ ownerId }) }));
      refreshTimeline();
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  }

  if (!lead) {
    return <p className={`text-sm ${error ? 'text-red-600' : 'text-slate-600'}`}>{error || 'Loading…'}</p>;
  }

  const owner = lead.ownerId === user.id ? user.name : (users.find((u) => u.id === lead.ownerId)?.name ?? '—');
  const fields = [
    ['Phone', lead.phone],
    ['Alternate phone', lead.altPhone],
    ['Email', lead.email],
    ['Status', statuses.find((s) => s.id === lead.statusId)?.name],
    ['Owner', owner],
    ['Source', lead.source],
    ['Tags', lead.tags.join(', ')],
  ];

  return (
    <>
      <Link href="/dashboard/leads" className="text-sm text-blue-600">← Leads</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto break-all text-xl font-semibold">{lead.name}</h1>
        {canDeleteLead(user.role) && (
          <button className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
            disabled={busy} onClick={() => setConfirmDelete(true)}>Delete</button>
        )}
        <Link href={`/dashboard/leads/${id}/edit`} className={buttonClass}>Edit</Link>
      </div>
      <dl className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-slate-500">{label}</dt>
            <dd className="break-words">{value || '—'}</dd>
          </div>
        ))}
      </dl>
      {user.role !== 'rep' && (
        <label className="mt-3 block max-w-xs text-sm font-medium">
          Reassign to
          <select className={`${inputClass} mt-1`} disabled={busy} value="" onChange={(e) => void assign(e.target.value)}>
            <option value="" disabled>Choose a user</option>
            {users.filter((u) => u.id !== lead.ownerId).map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </label>
      )}
      {(error || optionsError) && <p role="alert" className="mt-2 text-sm text-red-600">{error || optionsError}</p>}
      {confirmDelete && canDeleteLead(user.role) && (
        <DeleteLeadDialog lead={lead} cancel={() => setConfirmDelete(false)}
          deleted={() => router.replace('/dashboard/leads')} />
      )}
      <LeadTimeline key={id + ':' + revision} leadId={id} statuses={statuses} />
      <LeadNotes leadId={id} users={users} onChange={refreshTimeline} />
      <LeadTasks leadId={id} users={users} onChange={refreshTimeline} />
    </>
  );
}
