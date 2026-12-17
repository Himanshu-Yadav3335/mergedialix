'use client';

import { useState, type FormEvent } from 'react';
import type { LeadNoteResponse, UserResponse } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { buttonClass, errorText, inputClass } from '@/lib/leads';
import { usePaged } from '@/lib/paged';
import { useUser } from '@/lib/user-context';

export function LeadNotes({ leadId, users, onChange }: Readonly<{
  leadId: string; users: UserResponse[]; onChange: () => void;
}>) {
  const user = useUser();
  const notes = usePaged<LeadNoteResponse>(`/leads/${leadId}/notes?limit=20`);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const author = (id: string) =>
    id === user.id ? 'You' : (users.find((u) => u.id === id)?.name ?? 'Team member');

  async function add(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch(`/leads/${leadId}/notes`, { method: 'POST', body: JSON.stringify({ body }) });
      setBody('');
      onChange();
      await notes.reload();
    } catch (err) {
      setError(errorText(err));
    }
    setSaving(false);
  }

  return (
    <section className="mt-8">
      <h2 className="font-semibold">Notes</h2>
      <form onSubmit={add} className="mt-2 space-y-2">
        <textarea aria-label="New note" className={inputClass} required maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
        <button type="submit" disabled={saving} className={buttonClass}>Add note</button>
      </form>
      {(error || notes.error) && <p role="alert" className="mt-2 text-sm text-red-600">{error || notes.error}</p>}
      <ul className="mt-3 space-y-2">
        {notes.items.map((note) => (
          <li key={note.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
            <p className="whitespace-pre-wrap break-words">{note.body}</p>
            <p className="mt-1 text-slate-500">{author(note.authorId)} · {new Date(note.createdAt).toLocaleString()}</p>
          </li>
        ))}
      </ul>
      {!notes.busy && !notes.error && notes.items.length === 0 && <p className="text-sm text-slate-600">No notes yet.</p>}
      {!notes.busy && notes.cursor && (
        <button className="mt-2 text-sm text-blue-600" onClick={() => void notes.more()}>Load more notes</button>
      )}
    </section>
  );
}
