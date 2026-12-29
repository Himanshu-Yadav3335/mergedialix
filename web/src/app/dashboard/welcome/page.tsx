'use client';

import Link from 'next/link';
import { useUser } from '@/lib/user-context';
import { SetupGuide } from './setup-guide';

export default function WelcomePage() {
  const user = useUser();
  return <section className="mx-auto max-w-3xl py-2 sm:py-5">
    <h1 className="text-2xl font-bold tracking-tight wrap-anywhere">Welcome, {user.name}</h1>
    {user.role === 'admin' && <SetupGuide />}
    <Link className="mt-6 inline-block text-sm font-semibold text-blue-700" href="/dashboard">Go to sales overview →</Link>
  </section>;
}
