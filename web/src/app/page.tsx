import Link from 'next/link';
import { Brand, Icon } from '@/components/workspace-icons';
import { ActivityPreview } from '@/components/activity-preview';
import { SalesFlow } from '@/components/sales-flow';
import styles from './landing.module.css';

const questions = [
  ['What can I try for free?', 'Explore a sample workspace without signing up. Log fictional calls and schedule follow-ups. Refresh the demo to reset your changes.'],
  ['Do I need a new phone number?', 'No. Reps can use their Android phone and existing SIM. Business call sync requires their permission.'],
  ['Who can see my leads?', 'Reps see their own leads, managers see their team and admins see the whole company.'],
  ['How do I join an existing team?', 'Ask your company admin for an account, then log in with your email and password.'],
];

function Actions() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link href="/demo" className={styles.primary}>Try for free <Icon name="arrow" /></Link>
      <Link href="/login" className={styles.secondary}>Log in</Link>
    </div>
  );
}

function CallPreview() {
  return (
    <figure className={styles.scene} aria-label="Example of an Android business call syncing to Asha’s CRM timeline">
      <div className={styles.phone}>
        <div className="flex justify-between px-1 font-semibold"><span>10:42</span><span>▴ ▰</span></div>
        <p className="mt-6 text-center text-slate-500">Business call</p>
        <strong className={styles.avatar}>AR</strong>
        <b className="block text-center text-[1.55em] tracking-tight">Asha Rao</b>
        <p className="text-center text-slate-500">Fern Studio</p>
        <div className={styles.wave}>{[8,17,25,12,34,21,38,14,25,12,31,19,9].map((h,i) =>
          <i key={i} style={{height: h + '%', animationDelay: i * 85 + 'ms'}} />)}</div>
        <p className="text-center font-semibold">04:18</p>
        <span className={styles.handset}><Icon name="phone" /></span>
      </div>
      <svg viewBox="0 0 560 460" aria-hidden="true" className={styles.connector}>
        <path d="M144 50V29Q144 12 161 12H362Q380 12 380 30V90" fill="none" stroke="#3c62ea" strokeWidth="2" strokeDasharray="5 6" />
        <path d="M372 71l8 8 8-8" fill="none" stroke="#3c62ea" strokeWidth="3" />
      </svg>
      <div className={styles.timeline}>
        <div className="flex items-center gap-2 font-bold"><Icon name="leads" /> Lead activity</div>
        <div className="my-4 border-y border-slate-100 py-3">
          <strong className="text-[1.25em]">Asha Rao</strong>
          <p className="text-slate-500">Assigned to Meera</p>
        </div>
        <div className={styles.event}><Icon name="phone" /><div><b>Call synced</b><p>4 min 18 sec · 10:42 am</p></div></div>
        <div className={styles.event}><Icon name="leads" /><div><b>Interested</b><p>Asked for a product tour</p></div></div>
        <div className={styles.event}><Icon name="calendar" /><div><b>Follow-up booked</b><p>Tomorrow · 11:00 am</p></div></div>
      </div>
      <figcaption className={styles.sync}><Icon name="refresh" size={16} /> SIM to CRM</figcaption>
    </figure>
  );
}

export default function HomePage() {
  return (
    <div className={styles.site}>
      <header className={styles.wrap}>
        <Brand />
        <nav className="hidden gap-7 text-sm font-medium text-slate-600 lg:flex">
          <a href="#workflow">How it works</a><a href="#features">Features</a>
          <Link href="/about">About us</Link><Link href="/careers">Careers</Link><a href="#faq">FAQs</a><Link href="/contact">Contact us</Link>
        </nav>
        <nav aria-label="Quick links" className="ml-auto flex gap-4 text-sm font-medium whitespace-nowrap lg:hidden">
          <Link href="/about">About us</Link><Link href="/careers">Careers</Link><Link href="/contact">Contact</Link>
        </nav>
        <Actions />
      </header>
      <main>
        <div className={styles.sky}>
          <div className={styles.wrap + ' ' + styles.split}>
            <div>
              <div className={styles.tag}><Icon name="phone" size={16} /> SIM-based CRM for Android teams</div>
              <h1>Every call has<br />a <span>next step.</span></h1>
              <p className={styles.copy}>Make calls from your usual SIM. Give every lead an owner, keep the conversation history and see who needs a follow-up.</p>
              <Actions />
              <p className="mt-4 text-sm text-slate-500">No sign-up. Explore with sample data.</p>
            </div>
            <CallPreview />
          </div>
        </div>
        <section id="workflow" className={styles.wrap + ' ' + styles.reveal}>
          <div className={styles.tag}>How it works</div>
          <h2>Follow one lead from start to finish.</h2>
          <SalesFlow />
        </section>
        <div className="bg-slate-950 text-white" id="features">
          <section className={styles.wrap + ' ' + styles.split + ' ' + styles.reveal}>
            <div>
              <div className={styles.tag}>Team reports</div>
              <h2>See the work behind the numbers.</h2>
              <p className="my-5 text-lg text-slate-300">Managers can review their team’s calls, leads and follow-ups. Switch metrics to explore a sample week.</p>
              <div className={styles.tree} aria-label="Example team structure">
                <strong>Sam · Manager</strong>
                <svg viewBox="0 0 200 27" aria-hidden="true"><path d="M100 0V14H1V27M100 14H199V27" fill="none" stroke="#7497f8" strokeWidth="1.5"/></svg>
                <div><span>Meera · Rep</span><span>Arjun · Rep</span></div>
              </div>
            </div>
            <div className="text-slate-950"><ActivityPreview /></div>
          </section>
        </div>
        <section id="faq" className={styles.wrap + ' ' + styles.reveal}>
          <div className={styles.tag}>FAQs</div>
          <h2>Before you get started</h2>
          {questions.map(([question, answer]) => (
            <details key={question} className="border-b border-slate-200 py-5">
              <summary className="cursor-pointer font-semibold">{question}</summary>
              <p className="mt-3 max-w-2xl text-slate-600">{answer}</p>
            </details>
          ))}
        </section>
        <div className={styles.wrap}>
          <div className={styles.banner}>
            <h2>Ready to try your first call?</h2>
            <Actions />
            <Link href="/onboarding" className="text-sm underline underline-offset-4">Set up a company workspace</Link>
          </div>
        </div>
      </main>
      <footer className={styles.wrap}>
        <Brand />
        <nav className="flex flex-wrap gap-5 text-sm font-medium">
          <Link href="/about">About us</Link><Link href="/careers">Careers</Link><Link href="/contact">Contact us</Link><Link href="/demo">Try for free</Link><Link href="/login">Log in</Link>
          <Link href="/onboarding">Company setup</Link><a href="#faq">FAQs</a>
        </nav>
      </footer>
    </div>
  );
}
