'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { RegistrationInput } from '@mergedialix/shared';
import { Brand } from '@/components/workspace-icons';
import { PasswordField } from '@/components/password-field';
import { ApiError, completeRegistration, reviewRegistration } from '@/lib/api';
import { buttonClass, errorText } from '@/lib/leads';
import { resetInput } from '@/lib/password-reset';

export default function VerifyCompanyPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [details, setDetails] = useState<RegistrationInput>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const fragment = location.hash.slice(1);
    setToken(previous => fragment || previous || '');
    history.replaceState(history.state, '', location.pathname);
  }, []);

  useEffect(() => {
    if (!token) return;
    let current = true;
    setError('');
    reviewRegistration(token).then(data => {
      if (current) setDetails(data);
    }).catch(err => {
      if (!current) return;
      if (err instanceof ApiError && err.status === 403) setToken('');
      setError(errorText(err));
    });
    return () => { current = false; };
  }, [token, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    setError('');
    try {
      await completeRegistration(resetInput(token, new FormData(event.currentTarget)));
      router.replace('/dashboard/welcome');
    } catch (err) {
      if (err instanceof ApiError && [403, 409].includes(err.status)) setToken('');
      setError(errorText(err));
      setBusy(false);
    }
  }

  return <main className="flex min-h-screen items-center justify-center px-4 py-8">
    <section className="panel w-full min-w-0 max-w-md p-6 text-sm sm:p-8">
      <Brand />
      <h1 className="mt-6 text-2xl font-bold tracking-tight">Finish setting up your workspace</h1>
      {token === '' ? <div className="mt-4 grid gap-4">
        <p role="alert">{error || 'Open the full verification link from your email.'}</p>
        <Link href="/onboarding" className={buttonClass + ' text-center'}>Start again</Link>
        <Link href="/login" className="text-center font-semibold text-blue-700">Sign in</Link>
      </div> : !details ? <div className="mt-4">
        {error ? <><p role="alert">{error}</p>
          <button className="mt-3 font-semibold text-blue-700" onClick={() => setAttempt(n => n + 1)}>Try again</button></>
          : <p role="status">Checking your link…</p>}
      </div> : <form method="post" onSubmit={submit} className="mt-4 grid gap-4">
        <div className="grid gap-1 rounded-xl bg-slate-50 p-4 wrap-anywhere">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Free plan · Admin</p>
          <p className="text-lg font-semibold">{details.companyName}</p>
          <p>{details.name}</p><p>{details.email}</p><p>{details.phone}</p>
        </div>
        <p className="text-slate-600">Only continue if these details are yours. <Link href="/onboarding" className="font-semibold text-blue-700">Start over</Link></p>
        <PasswordField label="New password" name="password" autoComplete="new-password" minLength={12} />
        <PasswordField label="Confirm password" name="confirm" autoComplete="new-password" />
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button className={buttonClass + ' py-3'} disabled={busy}>{busy ? 'Creating workspace…' : 'Create workspace'}</button>
      </form>}
    </section>
  </main>;
}
