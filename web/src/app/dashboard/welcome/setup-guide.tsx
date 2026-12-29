'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { workspaceProfileSchema, type WorkspaceSetup } from '@mergedialix/shared';
import { Icon } from '@/components/workspace-icons';
import { apiFetch } from '@/lib/api';
import { setupProgress } from '@/lib/setup-progress';

const action = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50';
const endpoint = '/workspace-setup';

function Profile({ name, onSaved }: { name: string; onSaved: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = workspaceProfileSchema.safeParse({ companyName: new FormData(event.currentTarget).get('companyName') });
    if (!parsed.success) return setMessage(parsed.error.issues[0]?.message ?? 'Check your company name.');
    setBusy(true);
    setMessage('');
    try {
      await apiFetch<void>(endpoint, { method: 'PATCH', body: JSON.stringify(parsed.data) });
      onSaved(parsed.data.companyName);
      setMessage('Company name saved.');
      setEditing(false);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not save your company name.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    {editing ? <form onSubmit={save} className="mt-2 space-y-3">
      <label className="block text-sm">Company name
        <input autoFocus required disabled={busy} name="companyName" defaultValue={name} maxLength={120}
          className="mt-1 block w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900"/>
      </label>
      <p>This changes the name for everyone in your workspace.</p>
      <div className="flex flex-wrap gap-2">
        <button className={action} disabled={busy}>{busy ? 'Saving…' : 'Save name'}</button>
        <button type="button" disabled={busy} onClick={() => { setEditing(false); setMessage(''); }}>Cancel</button>
      </div>
    </form> : <div className="flex flex-wrap items-center gap-x-4">
      <span className="wrap-anywhere">{name}</span>
      <button className="min-h-10 font-semibold text-blue-700" onClick={() => { setEditing(true); setMessage(''); }}>Edit name</button>
    </div>}
    {message && <p role="status">{message}</p>}
  </>;
}

function AndroidGuide({ synced }: { synced: boolean }) {
  return <>
    <p>{synced ? 'A synced call has been linked to a lead in this workspace.' : 'Waiting for a call linked to a lead. Your team can use an existing business SIM.'}</p>
    <details className="mt-2">
      <summary className="cursor-pointer py-2 font-semibold text-blue-700">Android setup instructions</summary>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Install Mergedialix Pilot from your team’s approved Android installer. <Link href="/contact" className="text-blue-700 underline">Request pilot access</Link> if you need it.</li>
        <li>Sign in to this workspace. Open a lead assigned to you and check its primary number.</li>
        <li>Choose <b>Sync business calls</b>. Review the consent prompt. If you agree, select <b>Allow sync</b> and grant Android call-log access.</li>
        <li>Make or receive a new business call with that number. Once online, open <b>Check sync status</b> on the lead. This checklist refreshes automatically.</li>
      </ol>
      <p className="mt-3">Only future calls for selected primary numbers are eligible. Excluded numbers stay private. Choose <b>Stop syncing this number</b> to opt out.</p>
    </details>
  </>;
}

export function SetupGuide() {
  const [data, setData] = useState<WorkspaceSetup | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const result = await apiFetch<WorkspaceSetup>(endpoint, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setData(result);
        setError('');
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load setup progress.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const visible = () => { if (!document.hidden) void refresh(); };
    window.addEventListener('focus', visible);
    const timer = window.setInterval(visible, 30000);
    return () => {
      request.current?.abort();
      window.removeEventListener('focus', visible);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const warning = error && <div role="alert" className="my-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
    {error} {data && 'Showing the last available progress.'}
    <button className="ml-2 font-semibold underline" disabled={loading} onClick={refresh}>Retry</button>
  </div>;
  if (!data) return warning || <p role="status" className="py-6">Checking your workspace…</p>;

  const { steps, completed, percent, next } = setupProgress(data);
  const content = {
    profile: <Profile name={data.companyName} onSaved={companyName => {
      setData(current => current && { ...current, companyName });
      void refresh();
    }}/>,
    team: <>
      <p>{data.hasTeammate ? 'A teammate has joined or has a current invitation.' : 'Add a manager or rep in Members, then choose Invite to send an invitation or share a link.'}</p>
      <Link className={action + ' mt-3'} href="/dashboard/members">Open members</Link>
    </>,
    lead: <>
      <p>{data.hasLead ? 'Your workspace has leads.' : 'Enter a customer’s name and primary number, or bring in a spreadsheet.'}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link className={action} href="/dashboard/leads/new">Add lead</Link>
        <Link className={action} href="/dashboard/leads/import">Import CSV</Link>
      </div>
    </>,
    sync: <AndroidGuide synced={data.hasSyncedCall}/>,
    task: <>
      <p>{data.hasFollowUp ? 'Your team has a scheduled or completed follow-up.' : 'Open a lead, find Tasks, enter a title and due time, then choose Add task.'}</p>
      <Link className={action + ' mt-3'} href={data.hasFollowUp ? '/dashboard/follow-ups' : data.hasLead ? '/dashboard/leads' : '/dashboard/leads/new'}>
        {data.hasFollowUp ? 'View calendar' : data.hasLead ? 'Choose a lead' : 'Add a lead first'}
      </Link>
    </>,
  };

  return <>
    <div className="mt-5 rounded-2xl bg-slate-950 p-5 text-white sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{next ? 'Workspace setup' : 'Your workspace is ready'}</h2>
        <button className="flex min-h-10 items-center gap-2 text-sm text-teal-200" onClick={refresh} disabled={loading}>
          <Icon name="refresh" size={16}/>{loading ? 'Checking…' : 'Refresh'}
        </button>
      </div>
      <div className="my-3 h-2 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label="Workspace setup" aria-valuenow={percent}>
        <div className="h-full rounded-full bg-teal-300 transition-all" style={{ width: percent + '%' }}/>
      </div>
      <p role="status" className="text-sm text-slate-200">{completed} of {steps.length} complete · {percent}%</p>
      {next && <a className="mt-4 inline-flex items-center gap-2 font-medium text-teal-200" href={'#setup-' + next.id}>Next up · {next.title} <Icon name="arrow" size={16}/></a>}
    </div>
    {warning}
    <ol className="mt-5 space-y-3">
      {steps.map((step, index) => (
        <li key={step.id} id={'setup-' + step.id} className={'panel flex scroll-mt-6 gap-3 p-4 sm:gap-4 sm:p-5 ' + (step === next ? 'ring-2 ring-blue-500' : '')}>
          <span aria-hidden="true" className={'grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ' +
            (step.done ? 'bg-teal-100 text-teal-800' : 'bg-blue-50 text-blue-700')}>{step.done ? '✓' : index + 1}</span>
          <div className="min-w-0 flex-1">
            <h3 className="pt-1 font-semibold">{step.title}<span className="sr-only">{step.done ? ' complete' : ' pending'}</span></h3>
            <div className="mt-1 text-sm leading-6 text-slate-600">{content[step.id]}</div>
          </div>
        </li>
      ))}
    </ol>
  </>;
}
