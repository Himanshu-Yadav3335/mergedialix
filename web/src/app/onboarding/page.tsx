import Link from 'next/link';
import { Brand, Icon } from '@/components/workspace-icons';
import { SetupForm } from './setup-form';

export const metadata = { title: 'Create a company | Mergedialix' };

export default function OnboardingPage() {
  return (
    <main className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
      <header className="flex items-center justify-between">
        <Link href="/" aria-label="Mergedialix home"><Brand /></Link>
        <Link className="text-sm font-semibold text-blue-700 hover:underline" href="/login">Sign in</Link>
      </header>
      <div className="mt-9 grid items-center gap-7 md:mt-16 md:grid-cols-2 md:gap-14">
        <section>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">Free plan</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Create your company workspace</h1>
          <p className="mt-4 leading-relaxed text-slate-600">Start as your company’s first admin. After verifying your email, you can invite teammates and add leads to a ready-to-use sales pipeline.</p>
          <div className="mt-6 flex items-start gap-3 rounded-xl bg-blue-50 p-4 text-sm text-blue-950">
            <span className="mt-0.5 text-blue-700"><Icon name="members" /></span>
            <div><h2 className="font-semibold">Joining an existing team?</h2>
              <p className="mt-1">Use the invitation from your admin. This form creates a separate workspace.</p>
            </div>
          </div>
          <Link href="/demo" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-blue-700">
            Explore the demo first <Icon name="arrow" size={16} />
          </Link>
        </section>
        <SetupForm />
      </div>
    </main>
  );
}
