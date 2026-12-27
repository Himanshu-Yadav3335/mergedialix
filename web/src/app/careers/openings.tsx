'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { RESUME_LIMIT, candidateSchema, type Opening, type CareersPage } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import s from './careers.module.css';

function encode(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Unable to read this file. Please choose another PDF.'));
    reader.readAsDataURL(file);
  });
}

function Application({ job }: { job: Opening }) {
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<boolean>();
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = candidateSchema.safeParse({ name: data.get('name'), email: data.get('email'),
      note: data.get('note'), consent: data.has('consent') });
    const file = data.get('resume');
    if (!fields.success) return setError('Check your name, email address and consent.');
    if (!(file instanceof File) || !file.size || file.size > RESUME_LIMIT || !file.name.toLowerCase().endsWith('.pdf')) {
      return setError('Choose a PDF résumé up to 2 MB.');
    }
    setBusy(true);
    setError('');
    try {
      const resume = await encode(file);
      const result = await apiFetch<{ confirmationQueued: boolean }>('/careers/' + job.id + '/apply', {
        method: 'POST', body: JSON.stringify({ ...fields.data, resume }),
      });
      setReceipt(result.confirmationQueued);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  if (receipt !== undefined) return <div role="status" className={s.received}>
    <strong>Application received</strong>
    <p>{receipt ? 'Check your email for a confirmation.' : 'We saved your application but could not confirm email delivery. No need to reapply.'}</p>
  </div>;
  return <form className={s.form} onSubmit={submit}>
    <h3>Apply for {job.title}</h3>
    <label>Full name<input name="name" autoComplete="name" required maxLength={100}/></label>
    <label>Email address<input type="email" name="email" autoComplete="email" required maxLength={254}/></label>
    <label>Résumé · PDF up to 2 MB<input name="resume" type="file" accept=".pdf,application/pdf" required /></label>
    <label>Note to the hiring team (optional)<textarea name="note" rows={4} maxLength={1500}
      placeholder="What would you like us to know about your experience?"/></label>
    <label className={s.check}><input name="consent" type="checkbox" required />
      I agree to Mergedialix storing my details and résumé to review this application and contact me about this role.</label>
    {error && <p className="text-red-700" role="alert">{error}</p>}
    <button className={s.button} disabled={busy}>{busy ? 'Submitting…' : 'Submit application'}</button>
  </form>;
}

export function Openings() {
  const [jobs, setJobs] = useState<Opening[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  async function load(cursor: string | null) {
    setLoading(true);
    setError('');
    try {
      const result = await apiFetch<CareersPage<Opening>>('/careers' + (cursor ? '?cursor=' + cursor : ''));
      setJobs(old => cursor ? old.concat(result.items) : result.items);
      setNext(result.next);
    } catch { setError('We couldn’t load job openings.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(null); }, []);
  return <>
    {jobs.map(job => <details className={s.job} key={job.id}>
      <summary><span><strong>{job.title}</strong><small>{job.location} · {job.kind}</small></span>
        <span className={s.link}>View &amp; apply</span></summary>
      <div className={s.details}><p>{job.description}</p><Application job={job}/></div>
    </details>)}
    {loading && <p role="status">Loading openings…</p>}
    {error && <p role="alert">{error} <button className={s.link} onClick={() => load(next)}>Try again</button></p>}
    {next && !loading && !error && <button className={s.link} onClick={() => load(next)}>More openings ↓</button>}
    {!jobs.length && !loading && !error && <div className={s.empty}>
      <div><h3>No open positions right now</h3><p>Check back here for new jobs and internships.</p></div>
      <Link className={s.link} href="/demo">Explore the product →</Link>
    </div>}
  </>;
}
