'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { acceptInvitationSchema } from '@mergedialix/shared';
import { Brand } from '@/components/workspace-icons';
import { acceptInvitation } from '@/lib/api';
import { buttonClass, inputClass, errorText } from '@/lib/leads';

export default function InvitePage() {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // Fragments stay out of HTTP request logs. Remove the link from browser history too.
    const fragment = window.location.hash.slice(1);
    setToken(previous => fragment || previous || '');
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = acceptInvitationSchema.safeParse({
      token, email: data.get('email'), password: data.get('password'),
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check your details.');
    if (data.get('confirm') !== parsed.data.password) return setError('Passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await acceptInvitation(parsed.data);
      setToken('');
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return <main className="flex min-h-screen items-center justify-center px-4 py-8">
    <section className="panel w-full max-w-sm p-7 text-sm">
      <Brand />
      <h1 className="mt-7 text-xl font-semibold tracking-tight">
        {done ? 'Password created' : 'Join your workspace'}
      </h1>
      {done ? <div className="mt-4 grid gap-5">
        <p>Sign in with your invited email and new password.</p>
        <Link href="/login" className={buttonClass + ' text-center'}>Sign in</Link>
      </div> : token === null ? <p role="status">Opening invitation…</p> :
        !token ? <p className="mt-3" role="alert">Open the full invitation link from your admin.</p> :
        <form method="post" onSubmit={submit} className="mt-5 grid gap-4">
          <label>Invited email<input autoComplete="username" type="email" name="email" required className={inputClass} /></label>
          <label>New password<input type="password" autoComplete="new-password" name="password"
            minLength={12} required className={inputClass} />
            <span className="text-xs text-slate-600">Use at least 12 characters.</span>
          </label>
          <label>Confirm password<input type="password" name="confirm" autoComplete="new-password" required className={inputClass} /></label>
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <button className={buttonClass} disabled={busy}>{busy ? 'Saving…' : 'Create password'}</button>
        </form>}
    </section>
  </main>;
}
