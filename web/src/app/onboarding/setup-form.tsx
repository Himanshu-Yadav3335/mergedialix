'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { registrationSchema, type RegistrationInput } from '@mergedialix/shared';
import { countdown, recordRequest, secondsUntilResend, type RequestHistory } from '@/lib/registration-feedback';
import { requestRegistration } from '@/lib/api';
import { buttonClass, errorText, inputClass } from '@/lib/leads';

const fields = [
  ['companyName', 'Company name', 'text', 'organization', 'Example Sales'],
  ['name', 'Your full name', 'text', 'name', 'Full name'],
  ['email', 'Work email', 'email', 'email', 'you@company.com'],
  ['phone', 'Mobile number with country code', 'tel', 'tel', '+91 98765 43210'],
] as const;

export function SetupForm({ children }: { children: ReactNode }) {
  const [history, setHistory] = useState<RequestHistory>(() => new Map());
  const [email, setEmail] = useState('');
  const [now, setNow] = useState(0);
  const [resent, setResent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [details, setDetails] = useState<RegistrationInput>();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const remaining = secondsUntilResend(history, email, now);
  const waiting = remaining > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  useEffect(() => {
    if (sent) heading.current?.focus();
  }, [sent]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = registrationSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!result.success) return setError(result.error.issues[0]?.message ?? 'Check your details.');
    void request(result.data);
  }

  async function request(data: RegistrationInput) {
    if (busy || secondsUntilResend(history, data.email, Date.now())) return;
    setBusy(true);
    setError('');
    setResent(false);
    try {
      await requestRegistration(data);
      const time = Date.now();
      setHistory(previous => recordRequest(previous, data.email, time));
      setNow(time);
      setEmail(data.email);
      setDetails(data);
      setResent(sent);
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent && details) return <section className="panel mx-auto mt-8 max-w-lg p-6 text-sm leading-relaxed sm:mt-14 sm:p-8">
    <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-blue-50 text-blue-700">
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <rect x="2" y="5" width="20" height="14" rx="3" /><path d="m3 7 9 6 9-6" />
      </svg>
    </div>
    <h1 ref={heading} tabIndex={-1} className="mt-4 text-center text-2xl font-bold tracking-tight outline-none">Check your email</h1>
    <p className="mt-2 text-center font-semibold wrap-anywhere">{details.email}</p>
    <p className="mt-3 text-center text-slate-600">Only new addresses receive a company verification link. Check your inbox and spam folder. The link expires in 30 minutes.</p>
    <div className="mt-5 grid gap-2">
      <button type="button" disabled={busy || waiting} onClick={() => request(details)}
        className={buttonClass + ' py-3 disabled:cursor-not-allowed'}>
        {busy ? 'Requesting…' : waiting ? 'Resend in ' + countdown(remaining) : 'Resend verification email'}
      </button>
      <button type="button" disabled={busy} onClick={() => { setError(''); setSent(false); setNow(Date.now()); }}
        className="py-2 font-semibold text-blue-700 hover:underline">Edit email or details</button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <p role="status" className="text-center text-slate-600 empty:hidden">
        {resent && 'Another verification request was submitted.'}
        {remaining > 60 && ' Three requests made. Wait for the timer before trying again.'}
      </p>
    </div>
    <div className="mt-4 border-t border-slate-200 pt-5">
      <h2 className="font-semibold">Already a member?</h2>
      <p className="mt-1 text-slate-600">An email already registered or invited can’t create a second workspace. Use a different email for a new company.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link className="rounded-lg bg-blue-50 px-4 py-2 font-semibold text-blue-800 hover:bg-blue-100" href="/login">Sign in</Link>
        <Link className="rounded-lg border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-50" href="/forgot-password">Forgot password?</Link>
      </div>
      <h2 className="mt-5 font-semibold">Invited but haven’t set a password?</h2>
      <p className="mt-1 text-slate-600">Open your team invitation. If it’s missing or expired, ask your admin to resend it from Members.</p>
    </div>
  </section>;

  return <div className="mt-9 grid items-center gap-7 md:mt-16 md:grid-cols-2 md:gap-14">
    {children}
    <form method="post" onSubmit={submit} className="panel grid min-w-0 gap-4 p-6 text-sm sm:p-8">
      <h2 className="text-xl font-semibold">Company and admin details</h2>
      {fields.map(([name, label, type, autoComplete, placeholder]) =>
        <label key={name} className="font-medium">{label}
          <input className={inputClass + ' mt-1 font-normal'} name={name} type={type} autoComplete={autoComplete}
            required maxLength={type === 'email' ? 254 : type === 'tel' ? 25 : 120}
            disabled={busy} defaultValue={details?.[name]} placeholder={placeholder}
            onChange={name === 'email' ? e => { setEmail(e.target.value); setNow(Date.now()); } : undefined} />
        </label>)}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className={buttonClass + ' mt-1 py-3'} disabled={busy || waiting}>
        {busy ? 'Requesting…' : waiting ? 'Try again in ' + countdown(remaining) : 'Send verification email'}
      </button>
    </form>
  </div>;
}
