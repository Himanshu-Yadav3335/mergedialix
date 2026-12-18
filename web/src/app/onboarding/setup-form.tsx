'use client';

import { useState, type FormEvent } from 'react';

const fields = [
  ['Company name', 'text', 'organization'],
  ['Contact name', 'text', 'name'],
  ['Work email', 'email', 'email'],
  ['Mobile number (optional)', 'tel', 'tel'],
  ['Team size', 'number', 'off'],
  ['Industry', 'text', 'off'],
] as const;

export function SetupForm({ contact }: { contact?: string }) {
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const lines = fields.flatMap(([label]) => {
      const value = String(form.get(label) ?? '').trim();
      return value ? [label + ': ' + value] : [];
    });
    setDraft(['Please help us set up a Mergedialix workspace.', ...lines].join('\n'));
  }

  return (
    <section className="panel p-6">
      <h2 className="text-xl font-bold">Set up a new company</h2>
      <p className="my-3 text-sm leading-relaxed text-slate-600">
        Prepare a request to share with {contact || 'your Mergedialix contact'}. Setup is manual. Nothing is sent or saved by this form.
      </p>
      <form method="post" onSubmit={prepare} hidden={!!draft}>
        {fields.map(([label, type, autoComplete]) => (
          <label key={label} className="mb-3 block text-sm font-medium">{label}
            <input className="mt-1 block w-full rounded-lg border border-slate-300 p-2" name={label}
              type={type} required={type !== 'tel'} autoComplete={autoComplete} maxLength={120}
              min={type === 'number' ? 1 : undefined} max={type === 'number' ? 1000000 : undefined}
              pattern={type === 'text' ? '.*\\S.*' : type === 'tel' ? '[+]?[0-9]{7,15}' : undefined}
              title={type === 'tel' ? 'Enter 7 to 15 digits with an optional leading +' : undefined} />
          </label>
        ))}
        <button className="mt-2 rounded-lg bg-slate-950 px-4 py-3 font-semibold text-white">Review request</button>
      </form>
      {draft && (
        <div>
          <textarea aria-label="Setup request" readOnly value={draft} rows={9} className="w-full rounded-lg bg-slate-50 p-3 text-sm" />
          <div className="mt-4 flex flex-wrap items-center gap-4 font-semibold text-blue-700">
            {contact && <a href={'mailto:' + contact + '?subject=Workspace%20setup&body=' + encodeURIComponent(draft)}>Open email app</a>}
            <button onClick={async () => {
              try {
                await navigator.clipboard.writeText(draft);
                setStatus('Copied. Share the request with your Mergedialix contact.');
              } catch {
                setStatus('Select the request above and copy it manually.');
              }
            }}>Copy request</button>
            <button onClick={() => { setDraft(''); setStatus(''); }}>Edit</button>
          </div>
          <p role="status" className="mt-3 text-sm">{status}</p>
        </div>
      )}
    </section>
  );
}
