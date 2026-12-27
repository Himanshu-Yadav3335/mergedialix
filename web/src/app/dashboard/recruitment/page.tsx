'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { APPLICATION_STAGES, JOB_TYPES, openingSchema, type Candidate, type CareersPage, type Opening } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { useUser } from '@/lib/user-context';

const field = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal';
const primary = 'rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50';
const link = 'text-sm font-semibold text-blue-700 hover:underline disabled:opacity-50';
const base = '/recruitment';
const message = (err: unknown) => err instanceof Error ? err.message : 'Please try again.';

function collection<T>(name: string, cursor?: string) {
  return apiFetch<CareersPage<T>>(base + name + (cursor ? '?cursor=' + cursor : ''));
}

export default function Recruitment() {
  const user = useUser();
  if (user.role !== 'admin') return <p>Recruitment requires administrator access.</p>;
  return <Workspace/>;
}

function Workspace() {
  const [jobs, setJobs] = useState<CareersPage<Opening>>();
  const [applications, setApplications] = useState<CareersPage<Candidate>>();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await work(); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  async function refresh() {
    const [roles, rows] = await Promise.all([collection<Opening>('/jobs'), collection<Candidate>('/applications')]);
    setJobs(roles);
    setApplications(rows);
  }
  useEffect(() => { void run(refresh); }, []);
  function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = openingSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!input.success) return setError('Enter a title, location, type and description.');
    void run(async () => {
      const { id } = await apiFetch<{ id: string }>(base + '/jobs', { method: 'POST', body: JSON.stringify(input.data) });
      setJobs(old => ({ items: [{ ...input.data, id, open: true }, ...(old?.items ?? [])], next: old?.next ?? null }));
      setCreating(false);
      setNotice('Opening published on the Careers page.');
    });
  }
  function toggle(job: Opening) {
    void run(async () => {
      await apiFetch(base + '/jobs/' + job.id, { method: 'PATCH', body: JSON.stringify({ open: !job.open }) });
      setJobs(old => old && ({ ...old, items: old.items.map(item => item.id === job.id ? { ...item, open: !job.open } : item) }));
      setNotice(job.open ? 'Opening closed. Existing applications are still available.' : 'Opening published.');
    });
  }
  function update(row: Candidate, stage: Candidate['stage']) {
    void run(async () => {
      await apiFetch(base + '/applications/' + row.id, { method: 'PATCH', body: JSON.stringify({ stage }) });
      setApplications(old => old && ({ ...old, items: old.items.map(item => item.id === row.id ? { ...item, stage } : item) }));
      setNotice('Application stage saved.');
    });
  }
  function download(id: string) {
    void run(async () => {
      const file = await apiFetch<{ url: string }>(base + '/applications/' + id + '/resume');
      window.location.assign(file.url);
    });
  }
  return <div className="space-y-5 text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-3xl font-bold tracking-tight">Recruitment</h1>
        <Link href="/careers" className={link}>View public careers page ↗</Link></div>
      <div className="flex items-center gap-5">
        <button disabled={busy} className={link} onClick={() => run(refresh)}>Refresh</button>
        {jobs && <button className={primary} disabled={busy} onClick={() => setCreating(!creating)}>
          {creating ? 'Cancel' : '+ New opening'}</button>}
      </div>
    </header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {busy && <p role="status" className="text-sm text-slate-600">Working…</p>}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {creating && <form onSubmit={publish} className="panel grid gap-4 p-5 text-sm font-semibold sm:grid-cols-2">
      <h2 className="text-lg sm:col-span-2">Publish an opening</h2>
      <label>Job title<input name="title" required maxLength={100} className={field} /></label>
      <label>Location or remote region<input name="location" maxLength={100} required className={field} /></label>
      <label>Employment type<select name="kind" className={field}>{JOB_TYPES.map(kind => <option key={kind}>{kind}</option>)}</select></label>
      <label className="sm:col-span-2">Role description<textarea required rows={6} name="description" maxLength={4000}
        placeholder="Responsibilities, qualifications and what candidates can expect" className={field} /></label>
      <button className={primary + ' justify-self-start'} disabled={busy}>Publish on Careers</button>
    </form>}
    {applications && jobs && <div className="grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
      <section className="panel min-w-0 divide-y divide-slate-100 p-5 wrap-anywhere">
        <h2 className="pb-4 text-lg font-semibold">Applications</h2>
        {!applications.items.length && <p className="pt-4 text-slate-600">New applications will appear here.</p>}
        {applications.items.map(row => <article key={row.id} className="space-y-3 py-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h3 className="font-semibold">{row.name}</h3><p className="text-sm text-slate-600">{row.title} · {new Date(row.createdAt).toLocaleDateString('en-IN')}</p></div>
            <select aria-label={'Stage for ' + row.name} value={row.stage} disabled={busy}
              onChange={e => update(row, e.target.value as Candidate['stage'])}
              className="rounded-lg border border-blue-100 bg-blue-50 px-2 py-2 text-sm font-medium text-blue-700">
              {APPLICATION_STAGES.map(stage => <option key={stage}>{stage}</option>)}
            </select>
          </div>
          <p className="text-sm">{row.email}</p>
          {row.note && <details className="text-sm"><summary className="cursor-pointer font-medium">Candidate note</summary>
            <p className="mt-2 whitespace-pre-wrap">{row.note}</p></details>}
          <button className={link} disabled={busy} onClick={() => download(row.id)}>Download résumé (PDF)</button>
        </article>)}
        {applications.next && <button className={link} disabled={busy} onClick={() => run(async () => {
          const more = await collection<Candidate>('/applications', applications.next!);
          setApplications({ items: applications.items.concat(more.items), next: more.next });
        })}>Load more applications</button>}
      </section>
      <section className="panel min-w-0 divide-y divide-slate-100 p-5 wrap-anywhere">
        <h2 className="pb-4 text-lg font-semibold">Openings</h2>
        {!jobs.items.length && <p className="pt-4 text-slate-600">Use New opening to publish your first job or internship.</p>}
        {jobs.items.map(job => <article key={job.id} className="space-y-2 py-4">
          <h3 className="font-semibold">{job.title}</h3>
          <p className="text-sm text-slate-600">{job.kind} · {job.location}</p>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className={job.open ? 'text-emerald-700' : 'text-slate-500'}>{job.open ? 'Published' : 'Closed'}</span>
            <button className={link} disabled={busy} onClick={() => toggle(job)}>{job.open ? 'Close opening' : 'Reopen'}</button>
          </div>
        </article>)}
        {jobs.next && <button className={link} disabled={busy} onClick={() => run(async () => {
          const more = await collection<Opening>('/jobs', jobs.next!);
          setJobs({ items: jobs.items.concat(more.items), next: more.next });
        })}>Load more openings</button>}
      </section>
    </div>}
  </div>;
}
