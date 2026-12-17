'use client';

import { useState, type FormEvent } from 'react';
import type { TaskResponse, UserResponse } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { buttonClass, errorText, inputClass } from '@/lib/leads';
import { usePaged } from '@/lib/paged';
import { useUser } from '@/lib/user-context';

const EMPTY = { title: '', dueAt: '', note: '', assignedTo: '' };

/** ISO time to the local "YYYY-MM-DDTHH:mm" that datetime-local expects. */
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function LeadTasks({ leadId, users, onChange }: Readonly<{
  leadId: string; users: UserResponse[]; onChange: () => void;
}>) {
  const user = useUser();
  const tasks = usePaged<TaskResponse>(`/tasks?leadId=${leadId}&limit=20`);
  const [values, setValues] = useState(EMPTY);
  const [editing, setEditing] = useState<TaskResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof EMPTY, value: string) => setValues({ ...values, [key]: value });

  const assignee = (id: string) =>
    id === user.id ? 'You' : (users.find((u) => u.id === id)?.name ?? 'Team member');

  function reset() {
    setEditing(null);
    setValues(EMPTY);
  }

  function edit(task: TaskResponse) {
    setEditing(task);
    setValues({ title: task.title, dueAt: toLocalInput(task.dueAt), note: task.note ?? '', assignedTo: task.assignedTo });
  }

  async function run(path: string, method: 'POST' | 'PATCH', body?: object) {
    setBusy(true);
    setError('');
    let ok = false;
    try {
      await apiFetch(path, { method, body: body && JSON.stringify(body) });
      ok = true;
      onChange();
      await tasks.reload();
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
    return ok;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = {
      title: values.title,
      dueAt: new Date(values.dueAt).toISOString(),
      // Editing sends null to clear the note.
      note: values.note.trim() || (editing ? null : undefined),
      assignedTo: values.assignedTo && values.assignedTo !== editing?.assignedTo ? values.assignedTo : undefined,
    };
    const saved = editing
      ? await run(`/tasks/${editing.id}`, 'PATCH', body)
      : await run('/tasks', 'POST', { ...body, leadId });
    if (saved) reset();
  }

  return (
    <section className="mt-8">
      <h2 className="font-semibold">Tasks</h2>
      <form onSubmit={submit} className="mt-2 grid gap-2 sm:grid-cols-2">
        <input aria-label="Title" placeholder="Title" className={inputClass} required maxLength={200} value={values.title} onChange={(e) => set('title', e.target.value)} />
        <input aria-label="Due" type="datetime-local" className={inputClass} required value={values.dueAt} onChange={(e) => set('dueAt', e.target.value)} />
        <input aria-label="Note" placeholder="Note (optional)" className={inputClass} maxLength={2000} value={values.note} onChange={(e) => set('note', e.target.value)} />
        {user.role !== 'rep' && (
          <select aria-label="Assignee" className={inputClass} value={values.assignedTo} onChange={(e) => set('assignedTo', e.target.value)}>
            <option value="">{editing ? 'Keep assignee' : 'Assign to me'}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        )}
        <div className="flex gap-3">
          <button type="submit" disabled={busy} className={buttonClass}>{editing ? 'Save task' : 'Add task'}</button>
          {editing && <button type="button" className="text-sm text-blue-600" onClick={reset}>Stop editing</button>}
        </div>
      </form>
      {(error || tasks.error) && <p role="alert" className="mt-2 text-sm text-red-600">{error || tasks.error}</p>}
      <ul className="mt-3 space-y-2">
        {tasks.items.map((task) => (
          <li key={task.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
            <p className="font-medium">{task.title}</p>
            {task.note && <p className="break-words">{task.note}</p>}
            <p className="text-slate-500">Due {new Date(task.dueAt).toLocaleString()} · {assignee(task.assignedTo)} · {task.status}</p>
            {task.status === 'pending' && (
              <div className="mt-1 flex gap-4 text-blue-600">
                <button disabled={busy} onClick={() => void run(`/tasks/${task.id}/complete`, 'POST')}>Complete</button>
                <button disabled={busy} onClick={() => edit(task)}>Edit</button>
                <button disabled={busy} onClick={() => void run(`/tasks/${task.id}`, 'PATCH', { status: 'cancelled' })}>Cancel task</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!tasks.busy && !tasks.error && tasks.items.length === 0 && <p className="text-sm text-slate-600">No tasks yet.</p>}
      {!tasks.busy && tasks.cursor && (
        <button className="mt-2 text-sm text-blue-600" onClick={() => void tasks.more()}>Load more tasks</button>
      )}
    </section>
  );
}
