'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Brand } from '@/components/workspace-icons';
import { ApiError, resetPassword } from '@/lib/api';
import { buttonClass, errorText, inputClass } from '@/lib/leads';
import { resetInput } from '@/lib/password-reset';

export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const fragment = location.hash.slice(1);
    setToken(previous => fragment || previous || '');
    history.replaceState(history.state, '', location.pathname);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    setError('');
    try {
      await resetPassword(resetInput(token, new FormData(event.currentTarget)));
      setDone(true);
      setToken('');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INVALID_PASSWORD_RESET') setToken('');
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return <main className="flex min-h-screen items-center justify-center px-4 py-8">
    <section className="panel w-full max-w-sm p-7 text-sm">
      <Brand />
      <h1 className="mt-7 text-xl font-semibold tracking-tight">{done ? 'Password updated' : 'Reset your password'}</h1>
      {done ? <div className="mt-4 grid gap-5">
        <p role="status">You’ve been signed out on all devices. Sign in again with your new password.</p>
        <Link href="/login" className={buttonClass + ' text-center'}>Sign in</Link>
      </div> : token === null ? <p role="status">Opening link…</p> :
        !token ? <div className="mt-4 grid gap-5">
          <p role="alert">{error || 'Open the full link in your password reset email.'}</p>
          <Link href="/forgot-password" className={buttonClass + ' text-center'}>Request another link</Link>
        </div> :
        <form method="post" onSubmit={submit} className="mt-3 grid gap-5">
          <p className="text-slate-600">Choose a new password. This will sign you out on all devices.</p>
          <label className="font-medium">New password
            <input className={inputClass + ' mt-1'} type="password" name="password" autoComplete="new-password" minLength={12} required />
            <span className="text-xs font-normal text-slate-600">Use at least 12 characters.</span>
          </label>
          <label className="font-medium">Confirm new password
            <input className={inputClass + ' mt-1'} type="password" name="confirm" autoComplete="new-password" required />
          </label>
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <button className={buttonClass} disabled={busy}>{busy ? 'Saving…' : 'Reset password'}</button>
        </form>}
    </section>
  </main>;
}
