'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Brand } from '@/components/workspace-icons';
import { forgotPassword } from '@/lib/api';
import { buttonClass, errorText, inputClass } from '@/lib/leads';

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email'));
    setBusy(true);
    setError('');
    try {
      await forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return <main className="flex min-h-screen items-center justify-center px-4 py-8">
    <section className="panel w-full max-w-sm p-7 text-sm">
      <Brand />
      <h1 className="mt-7 text-xl font-semibold tracking-tight">{sent ? 'Check your email' : 'Forgot your password?'}</h1>
      {sent ? <div role="status" className="mt-3 grid gap-4 text-slate-600">
        <p>If this email belongs to an active account with a password, you’ll receive a link that works once for 30 minutes.</p>
        <p>Check your spam folder. If you’re joining for the first time, ask your admin for an invitation.</p>
        <button className="text-left font-semibold text-blue-700" onClick={() => setSent(false)}>Try another email</button>
      </div> : <form method="post" onSubmit={submit} className="mt-3 grid gap-5">
        <p className="text-slate-600">Enter your work email to request a password reset link.</p>
        <label className="font-medium">Email
          <input className={inputClass + ' mt-1'} type="email" name="email" autoComplete="username" maxLength={254} required />
        </label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={busy} className={buttonClass}>{busy ? 'Requesting…' : 'Send reset link'}</button>
      </form>}
      <Link className="mt-5 block text-center font-semibold text-blue-700" href="/login">Back to sign in</Link>
    </section>
  </main>;
}
