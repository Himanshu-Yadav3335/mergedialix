'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { InvitationResponse, UserResponse } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { buttonClass, errorText, inputClass } from '@/lib/leads';
import { directory, invitationFeedback, invitationLabel, memberInput } from '@/lib/members';
import { useUser } from '@/lib/user-context';

type Action = { kind: 'Add member'; member?: undefined } |
  { kind: 'Edit member' | 'Deactivate member'; member: UserResponse };

export default function MembersPage() {
  const user = useUser();
  return user.role === 'admin' ? <Directory self={user.id} /> :
    <p role="alert">Only admins can manage members.</p>;
}

function Directory({ self }: { self: string }) {
  const [invite, setInvite] = useState<UserResponse | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [members, setMembers] = useState<UserResponse[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [action, setAction] = useState<Action | null>(null);

  useEffect(() => {
    let current = true;
    directory(apiFetch).then(rows => {
      if (current) setMembers(rows.sort((a,b) => a.name.localeCompare(b.name)));
    }).catch(err => { if (current) setError(errorText(err)); });
    return () => { current = false; };
  }, []);

  if (error) return <p role="alert">{error} <button className="underline" onClick={() => location.reload()}>Retry</button></p>;
  if (!members.length) return <p role="status">Loading members…</p>;

  const byId = new Map(members.map(m => [m.id, m]));
  const visible = members.filter(m => (!role || m.role === role) &&
    (!status || m.isActive === (status === 'active')) &&
    [m.name, m.phone, m.email].some(value => value?.toLowerCase().includes(query.trim().toLowerCase())));

  function saved(member: UserResponse) {
    setMembers(rows => [member, ...rows.filter(row => row.id !== member.id)]);
    setQuery('');
    setRole('');
    setStatus('');
    setNotice(member.name + (member.isActive ? ' saved.' : ' is inactive.'));
    setAction(null);
  }

  return <>
    <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-bold tracking-tight">Members</h1>
        <p className="mt-1 text-sm text-slate-600">Manage company access and reporting lines.</p></div>
      <button className={buttonClass} onClick={() => setAction({ kind: 'Add member' })}>+ Add member</button>
    </header>
    {notice && <p role="status" className="mb-4 text-sm text-emerald-800">{notice}</p>}
    <section aria-label="Company directory" className="panel text-sm">
      <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-[1fr_10rem_10rem]">
        <input className={inputClass + ' col-span-2 md:col-span-1'} type="search" aria-label="Search members"
          placeholder="Search name, email or phone" value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="Filter by role" className={inputClass} value={role} onChange={e => setRole(e.target.value)}>
          <option value="">All roles</option><Roles />
        </select>
        <select aria-label="Filter by status" className={inputClass} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
      </div>
      <div className="grid grid-cols-1 bg-slate-50 px-5 py-3 text-xs font-semibold text-slate-600 md:grid-cols-[minmax(0,2fr)_1fr_1.2fr_8rem_9rem]">
        <span>Members ({visible.length} of {members.length})</span>
        {['Role','Manager','Status','Actions'].map(label => <span key={label} className="hidden md:block">{label}</span>)}
      </div>
      {!visible.length && <p className="p-8 text-center">No members match these filters.</p>}
      <ul>{visible.map(m => {
        const label = invitationLabel(m, now);
        const manager = m.managerId ? byId.get(m.managerId) : undefined;
        return <li key={m.id} className="grid grid-cols-2 items-center gap-y-3 border-t border-slate-100 px-5 py-4 md:grid-cols-[minmax(0,2fr)_1fr_1.2fr_8rem_9rem]">
          <div className="col-span-2 min-w-0 wrap-anywhere pr-3 md:col-span-1">
            <p className="font-semibold">{m.name}{self === m.id && ' (you)'}</p>
            <p className="text-xs text-slate-600">{m.phone}</p>
            <p className="text-xs text-slate-600">{m.email}</p>
          </div>
          <span className="capitalize">{m.role}</span>
          <span className="min-w-0 wrap-anywhere pr-2 text-slate-600">
            {m.role === 'rep' ? <><span className="md:hidden">Manager · </span>
              {manager?.name ?? 'Unassigned'}{manager && !manager.isActive && ' (inactive)'}</> : '—'}
          </span>
          <div className="grid justify-items-start gap-1">
          <span className={'w-fit rounded-full px-2.5 py-1 text-xs font-medium ' + (m.isActive ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600')}>
            {m.isActive ? 'Active' : 'Inactive'}
          </span>
          {label && <span className={'rounded-md px-2 py-1 text-xs ' +
            (label === 'Link expired' ? 'bg-amber-50 text-amber-900' : 'bg-blue-50 text-blue-800')}>{label}</span>}
          </div>
          {self !== m.id && <div className="flex flex-wrap gap-x-4 font-medium">
            {label && m.invitationStatus !== 'accepted' &&
              <button className="py-2 text-blue-700" onClick={() => setInvite(m)}>
                {m.invitationStatus === 'ready' ? 'Invite' : 'Resend'}
              </button>}
            <button className="py-2 text-blue-700" onClick={() => setAction({ kind: 'Edit member', member: m })}>Edit</button>
            {m.isActive && <button className="py-2 text-red-700" onClick={() => setAction({ kind: 'Deactivate member', member: m })}>Deactivate</button>}
          </div>}
        </li>;
      })}</ul>
    </section>
    {invite && <InviteDialog member={invite} close={() => setInvite(null)}
      issued={expiresAt => setMembers(rows => rows.map(row => row.id === invite.id
        ? { ...row, invitationStatus: 'pending', invitationExpiresAt: expiresAt } : row))} />}
    {action && <MemberDialog action={action} members={members} close={() => setAction(null)} saved={saved} />}
  </>;
}

function InviteDialog({ member, close, issued }: {
  member: UserResponse; close: () => void; issued: (expiresAt: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [link, setLink] = useState('');
  const [delivery, setDelivery] = useState<InvitationResponse['emailStatus']>();
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function generate(sendEmail: boolean) {
    setSending(sendEmail);
    setBusy(true);
    setMessage('');
    try {
      const result = await apiFetch<InvitationResponse>('/users/' + member.id + '/invite', {
        method: 'POST', body: JSON.stringify({ email: member.email, ...(sendEmail && { sendEmail }) }),
      });
      setDelivery(result.emailStatus);
      setLink(location.origin + '/invite#' + result.token);
      issued(result.expiresAt);
    } catch (err) {
      setMessage(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link copied.');
    } catch {
      setMessage('Select the link above and copy it manually.');
    }
  }

  return <dialog ref={dialog} aria-labelledby="invite-title" onCancel={e => busy ? e.preventDefault() : close()}
    className="m-auto w-[min(28rem,92vw)] rounded-2xl p-6 text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/40">
    <div className="grid gap-4 wrap-anywhere">
      <h2 id="invite-title" className="text-xl font-bold">Invite {member.name}</h2>
      <p className="rounded-lg bg-slate-50 p-3">{member.email} · {member.role}</p>
      <p>The password setup link works once and expires in 24 hours.</p>
      {link ? <>
        <p role="status" className={'rounded-lg p-3 ' + (delivery === 'unconfirmed'
          ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900')}>
          {invitationFeedback(delivery)}
        </p>
        <input aria-label="Invitation link" className={inputClass} readOnly value={link} onFocus={e => e.target.select()} />
      </> : member.invitationStatus === 'pending' &&
        <p className="text-amber-800">Sending an email or creating a new link disables the previous link.</p>}
      {message && <p role="status" className={link ? 'text-slate-700' : 'text-red-700'}>{message}</p>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button className="mr-auto py-2" disabled={busy} onClick={close}>{link ? 'Done' : 'Cancel'}</button>
        {link ? <button className={buttonClass} onClick={copy}>Copy link</button> : <>
          <button disabled={busy} className="rounded-md border border-slate-300 px-3 py-2 font-medium"
            onClick={() => generate(false)}>{busy && !sending ? 'Creating…' : 'Create link'}</button>
          <button disabled={busy} className={buttonClass} onClick={() => generate(true)}>
            {busy && sending ? 'Sending…' : member.invitationStatus === 'ready' ? 'Send invitation' : 'Resend email'}
          </button>
        </>}
      </div>
    </div>
  </dialog>;
}

function Roles() {
  return <><option value="rep">Rep</option><option value="manager">Manager</option><option value="admin">Admin</option></>;
}

function MemberDialog({ action, members, close, saved }: {
  action: Action; members: UserResponse[]; close: () => void; saved: (row: UserResponse) => void;
}) {
  const { member, kind } = action;
  const deactivate = kind === 'Deactivate member';
  const [role, setRole] = useState(member?.role ?? 'rep' as string);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const reports = member ? members.filter(m => m.managerId === member.id).length : 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const body = deactivate ? undefined : memberInput(new FormData(event.currentTarget), member);
      if (body && !Object.keys(body).length) return close();
      const path = member ? '/users/' + member.id + (deactivate ? '/deactivate' : '') : '/users';
      saved(await apiFetch<UserResponse>(path, {
        method: kind === 'Edit member' ? 'PATCH' : 'POST', body: JSON.stringify(body),
      }));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="member-title" onCancel={e => busy ? e.preventDefault() : close()}
    className="m-auto w-[min(28rem,92vw)] rounded-2xl p-6 text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/40">
    <form onSubmit={submit} className="grid gap-4 wrap-anywhere">
      <h2 id="member-title" className="text-xl font-bold">{kind}</h2>
      {deactivate ? <p>{member.name} will lose access immediately. You cannot reactivate this account here.
        {reports > 0 && ' Direct reports will stay assigned to this manager (' + reports + ').'}</p> : <>
        <label>Full name<input required maxLength={120} className={inputClass} name="name" defaultValue={member?.name} /></label>
        <label>Phone<input required type="tel" maxLength={25} className={inputClass} name="phone" defaultValue={member?.phone} /></label>
        <label>Email{!member?.email && ' (optional)'}<input type="email" required={!!member?.email} className={inputClass} name="email" defaultValue={member?.email} /></label>
        <label>Role<select name="role" className={inputClass} value={role} onChange={e => setRole(e.target.value)}><Roles /></select></label>
        {role === 'admin' && <p className="text-amber-800">Admins have full company access and can manage other users.</p>}
        {role === 'rep' && <label>Manager<select name="managerId" className={inputClass} defaultValue={member?.managerId ?? ''}>
          <option value="">Unassigned</option>
          {members.filter(m => m.role === 'manager' && m.id !== member?.id && (m.isActive || member?.managerId === m.id))
            .map(m => <option key={m.id} value={m.id}>{m.name} · {m.phone}{!m.isActive && ' (inactive)'}</option>)}
        </select></label>}
        {!member && <p className="text-slate-600">Add an email to send an invitation or create a private link after saving.</p>}
      </>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-4">
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button disabled={busy} className={deactivate ? 'rounded-md bg-red-700 px-4 py-2 text-white' : buttonClass}>
          {busy ? 'Saving…' : deactivate ? 'Deactivate' : member ? 'Save changes' : 'Add member'}
        </button>
      </div>
    </form>
  </dialog>;
}
