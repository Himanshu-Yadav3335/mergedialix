'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { LeadResponse } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { buttonClass, errorText, inputClass, useLeadOptions } from '@/lib/leads';
import { useUser } from '@/lib/user-context';

const TEXT_FIELDS = [
  ['name', 'Name', true],
  ['phone', 'Phone', true],
  ['altPhone', 'Alternate phone', false],
  ['email', 'Email', false],
  ['source', 'Source', false],
  ['tags', 'Tags (comma separated)', false],
] as const;

/** Create when no lead is given, otherwise edit. The API validates every field. */
export function LeadForm({ lead }: Readonly<{ lead?: LeadResponse }>) {
  const router = useRouter();
  const user = useUser();
  const { statuses, users, error: optionsError } = useLeadOptions();
  const [values, setValues] = useState({
    name: lead?.name ?? '',
    phone: lead?.phone ?? '',
    altPhone: lead?.altPhone ?? '',
    email: lead?.email ?? '',
    source: lead?.source ?? '',
    tags: lead?.tags.join(', ') ?? '',
    statusId: lead?.statusId ?? '',
    ownerId: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof values, value: string) => setValues({ ...values, [key]: value });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    // Editing sends null to clear a field; creating leaves it out.
    const optional = (value: string) => value.trim() || (lead ? null : undefined);
    const body = {
      name: values.name,
      phone: values.phone,
      altPhone: optional(values.altPhone),
      email: optional(values.email),
      source: optional(values.source),
      tags: values.tags.split(',').map((t) => t.trim()).filter(Boolean),
      statusId: values.statusId || undefined,
      ...(lead ? {} : { ownerId: values.ownerId || undefined }),
    };
    try {
      const saved = await apiFetch<LeadResponse>(lead ? `/leads/${lead.id}` : '/leads', {
        method: lead ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      });
      router.push(`/dashboard/leads/${saved.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 max-w-lg space-y-3">
      {TEXT_FIELDS.map(([key, label, required]) => (
        <label key={key} className="block text-sm font-medium">
          {label}
          <input className={`${inputClass} mt-1`} required={required} value={values[key]} onChange={(e) => set(key, e.target.value)} />
        </label>
      ))}
      <label className="block text-sm font-medium">
        Status
        <select className={`${inputClass} mt-1`} value={values.statusId} onChange={(e) => set('statusId', e.target.value)}>
          {!lead && <option value="">Default (first status)</option>}
          {statuses.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </label>
      {!lead && user.role !== 'rep' && (
        <label className="block text-sm font-medium">
          Owner
          <select className={`${inputClass} mt-1`} value={values.ownerId} onChange={(e) => set('ownerId', e.target.value)}>
            <option value="">Me</option>
            {users.filter((u) => u.id !== user.id).map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </label>
      )}
      {(error || optionsError) && (
        <p role="alert" className="text-sm text-red-600">{error || optionsError}</p>
      )}
      <div className="flex items-center gap-4">
        <button type="submit" disabled={busy} className={buttonClass}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <Link href={lead ? `/dashboard/leads/${lead.id}` : '/dashboard/leads'} className="text-sm text-blue-600">Cancel</Link>
      </div>
    </form>
  );
}
