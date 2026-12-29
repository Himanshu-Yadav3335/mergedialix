'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { workspaceProfileSchema, type WorkspaceSetup } from '@mergedialix/shared';
import { Icon } from '@/components/workspace-icons';
import { apiFetch } from '@/lib/api';
import { setupProgress } from '@/lib/setup-progress';
import s from './welcome.module.css';

const icons = { profile: 'overview', team: 'members', lead: 'leads', sync: 'phone', task: 'calendar' } as const;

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
    <details id="android-guide" className="mt-2">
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

  function showAndroid() {
    const guide = document.getElementById('android-guide');
    if (guide instanceof HTMLDetailsElement) {
      guide.open = true;
      guide.querySelector('summary')?.focus({ preventScroll: true });
    }
  }

  return <>
    {warning}
    <div className={s.layout}>
      <section className={s.progress} aria-label="Setup progress">
        <div className={s.heading}>
          <h2>Setup progress</h2>
          <button type="button" onClick={refresh} disabled={loading}>
            <Icon name="refresh" size={15}/>{loading ? 'Checking…' : 'Refresh'}
          </button>
        </div>
        <div className={s.summary}>
          <div className={s.ring} role="progressbar" aria-label="Workspace setup" aria-valuenow={percent}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="53" stroke="#e9eef8"/>
              <circle cx="60" cy="60" r="53" stroke={next ? '#2854e5' : '#0d947b'}
                pathLength="100" strokeDasharray={percent + ' 100'} strokeLinecap="round"/>
            </svg>
            <b>{percent}%</b>
          </div>
          <div role="status">
            <strong>{next ? completed + ' of ' + steps.length + ' steps complete' : 'Your workspace is ready'}</strong>
            <p>{next ? 'Updates automatically as you work.' : 'All five setup steps are complete.'}</p>
          </div>
        </div>
        {next ? <a className={s.next} href={'#setup-' + next.id} onClick={next.id === 'sync' ? showAndroid : undefined}>
          <span><small>Next up</small>{next.title}</span><Icon name="arrow"/>
        </a> : <Link className={s.next} href="/dashboard">Go to sales overview <Icon name="arrow"/></Link>}
      </section>

      <section className={s.checklist} aria-labelledby="checklist-title">
        <h2 id="checklist-title">Setup checklist</h2>
        <ol>
          {steps.map(step => (
            <li key={step.id} id={'setup-' + step.id} tabIndex={-1}
              data-state={step.done ? 'complete' : step === next ? 'next' : 'pending'}>
              <span className={s.symbol}><Icon name={icons[step.id]} size={21}/></span>
              <div className="min-w-0">
                <div className={s.row}>
                  <h3>{step.title}</h3>
                  <span className={s.badge}>{step.done ? '✓ Complete' : step === next ? 'Next up' : 'Pending'}</span>
                </div>
                <div className={s.content}>{content[step.id]}</div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <nav aria-label="Quick access" className={s.shortcuts}>
        <h2>Quick access</h2>
        <Link href="/dashboard/members"><Icon name="members"/>Members<Icon name="arrow" size={16}/></Link>
        <Link href="/dashboard/leads"><Icon name="leads"/>Leads<Icon name="arrow" size={16}/></Link>
        <a href="#setup-sync" onClick={showAndroid}><Icon name="phone"/>Android setup<Icon name="arrow" size={16}/></a>
        <Link href="/dashboard/follow-ups"><Icon name="calendar"/>Follow-ups<Icon name="arrow" size={16}/></Link>
      </nav>
    </div>
  </>;
}
