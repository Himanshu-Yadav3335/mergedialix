'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { registrationSchema, type RegistrationInput } from '@mergedialix/shared';
import { requestRegistration } from '@/lib/api';
import { buttonClass, errorText, inputClass } from '@/lib/leads';

const fields = [
  ['companyName', 'Company name', 'text', 'organization', 'Example Sales'],
  ['name', 'Your full name', 'text', 'name', 'Full name'],
  ['email', 'Work email', 'email', 'email', 'you@company.com'],
  ['phone', 'Mobile number with country code', 'tel', 'tel', '+91 98765 43210'],
] as const;

export function SetupForm() {
  const [details, setDetails] = useState<RegistrationInput>();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const result = registrationSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!result.success) return setError(result.error.issues[0]?.message ?? 'Check your details.');
    setBusy(true);
    setError('');
    try {
      await requestRegistration(result.data);
      setDetails(result.data);
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel min-w-0 p-6 text-sm sm:p-8">
    {sent && details ? <div className="grid gap-4 leading-relaxed">
      <h2 role="status" className="text-xl font-semibold">Check your email</h2>
      <p className="wrap-anywhere">If <strong>{details.email}</strong> is available, a verification link will arrive shortly. Open it within 30 minutes to set your password.</p>
      <p className="text-slate-600">Already have an account? <Link className="font-semibold text-blue-700" href="/login">Sign in</Link> or <Link className="font-semibold text-blue-700" href="/forgot-password">reset your password</Link>.</p>
      <button className="justify-self-start font-semibold text-blue-700" onClick={() => setSent(false)}>Edit details or resend</button>
    </div> : <form method="post" onSubmit={submit} className="grid gap-4">
      <h2 className="text-xl font-semibold">Company and admin details</h2>
      {fields.map(([name, label, type, autoComplete, placeholder]) =>
        <label key={name} className="font-medium">{label}
          <input className={inputClass + ' mt-1 font-normal'} name={name} type={type} autoComplete={autoComplete}
            required maxLength={type === 'email' ? 254 : type === 'tel' ? 25 : 120}
            defaultValue={details?.[name]} placeholder={placeholder} />
        </label>)}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className={buttonClass + ' mt-1 py-3'} disabled={busy}>{busy ? 'Requesting…' : 'Send verification email'}</button>
    </form>}
  </section>;
}
