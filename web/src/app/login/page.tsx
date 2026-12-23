'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { login } from '@/lib/api';
import { Brand } from '@/components/workspace-icons';

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 focus:border-blue-600 focus:outline-none';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form
        onSubmit={handleSubmit}
        className="panel w-full max-w-sm p-8"
      >
        <Link href="/" aria-label="Mergedialix home"><Brand /></Link>
        <h1 className="mt-7 text-xl font-semibold tracking-tight">Sign in to your workspace</h1>
        <label className="mt-6 block text-sm font-medium">
          Email
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="mt-4 block text-sm font-medium">
          Password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </label>
        <Link href="/forgot-password" className="mt-2 block text-right text-sm font-semibold text-blue-700 hover:underline">
          Forgot password?
        </Link>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full rounded-md bg-blue-600 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="mt-5 text-center text-sm text-slate-600">
          New to Mergedialix? <Link className="font-semibold text-blue-700" href="/onboarding">Get started</Link>
        </p>
        <Link href="/demo" className="mt-3 block text-center text-sm font-semibold text-blue-700">Try for free without signing in</Link>
      </form>
    </main>
  );
}
