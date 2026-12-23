'use client';

import Link from 'next/link';
import { useUser } from '@/lib/user-context';
import { Icon } from '@/components/workspace-icons';

const actions = [
  ['members', 'Invite your team', 'Add managers and sales reps, then send their invitations.', '/dashboard/members'],
  ['plus', 'Add your first lead', 'Enter a customer’s details and choose a sales stage.', '/dashboard/leads/new'],
  ['import', 'Import a CSV', 'Bring your existing leads into the sales pipeline.', '/dashboard/leads/import'],
] as const;

export default function WelcomePage() {
  const user = useUser();
  return <section className="mx-auto max-w-2xl py-6 sm:py-12">
    <h1 className="text-2xl font-bold tracking-tight wrap-anywhere">Welcome, {user.name}</h1>
    {user.role === 'admin' && <>
      <p className="mt-2 text-slate-600">Your workspace is ready. You can now invite teammates and start tracking leads.</p>
      <div className="mt-7 grid gap-3">{actions.map(([icon, title, description, href]) =>
        <Link key={href} href={href} className="panel flex items-center gap-4 p-5 hover:border-blue-400">
          <span className="rounded-xl bg-blue-50 p-3 text-blue-700"><Icon name={icon} /></span>
          <div className="flex-1"><h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-slate-600">{description}</p></div>
          <Icon name="arrow" />
        </Link>)}</div>
    </>}
    <Link className="mt-6 inline-block text-sm font-semibold text-blue-700" href="/dashboard">Go to sales overview →</Link>
  </section>;
}
