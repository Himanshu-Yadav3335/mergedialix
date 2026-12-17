'use client';

import { useEffect, useRef, useState } from 'react';
import type { LeadResponse } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { errorText } from '@/lib/leads';

interface Props {
  lead: LeadResponse;
  cancel: () => void;
  deleted: () => void;
}

export function DeleteLeadDialog({ lead, cancel, deleted }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>('/leads/' + lead.id, { method: 'DELETE' });
      deleted();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="delete-title" aria-describedby="delete-impact"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/50"
      onCancel={event => { event.preventDefault(); if (!busy) cancel(); }}>
      <svg aria-hidden="true" className="mb-4 size-11 rounded-full bg-rose-50 p-2.5 text-rose-700"
        viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
      </svg>
      <h2 id="delete-title" className="break-words text-lg font-semibold">Delete {lead.name}?</h2>
      <p className="mt-1 text-sm text-slate-500">{lead.phone}</p>
      <p id="delete-impact" className="mt-4 text-sm leading-6 text-slate-700">
        This permanently deletes the lead, all notes and all tasks. Call history stays in the CRM
        without a link to this lead. You can’t undo this action.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <div className="mt-6 flex justify-end gap-3 text-sm font-medium">
        <button className="rounded-lg border border-slate-300 px-4 py-2 hover:bg-slate-50"
          disabled={busy} onClick={cancel}>Cancel</button>
        <button className="rounded-lg bg-rose-700 px-4 py-2 text-white hover:bg-rose-800 disabled:opacity-60"
          disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete lead'}</button>
      </div>
    </dialog>
  );
}
