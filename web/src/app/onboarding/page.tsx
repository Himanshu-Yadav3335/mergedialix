import Link from 'next/link';
import { Brand } from '@/components/workspace-icons';
import { SetupForm } from './setup-form';

export const metadata = { title: 'Get started | Mergedialix' };

export default function OnboardingPage() {
  return (
    <main className="mx-auto max-w-5xl px-5 py-7">
      <header className="flex items-center justify-between">
        <Link href="/"><Brand /></Link>
        <Link className="font-semibold text-blue-700" href="/login">Sign in</Link>
      </header>
      <div className="mt-10 grid items-start gap-8 md:mt-20 md:grid-cols-2">
        <section>
          <h1 className="text-4xl font-bold tracking-tight">Get started with Mergedialix</h1>
          <p className="mt-5 leading-relaxed text-slate-600">Explore a sample workspace first. Try logging a call and scheduling a callback without creating an account.</p>
          <Link href="/demo" className="mt-5 inline-flex rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700">Try for free →</Link>
          <h2 className="mt-8 font-semibold">Joining an existing team?</h2>
          <p className="mt-2 text-slate-600">Ask your company admin to add you, then <Link className="text-blue-700 underline" href="/login">sign in</Link>.</p>
        </section>
        <SetupForm contact={process.env.ONBOARDING_CONTACT_EMAIL?.trim()} />
      </div>
    </main>
  );
}
