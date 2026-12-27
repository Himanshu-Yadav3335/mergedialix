import type { Metadata } from 'next';
import Link from 'next/link';
import { Brand, Icon } from '@/components/workspace-icons';
import s from './about.module.css';

export const metadata: Metadata = {
  title: 'About Mergedialix | Mobile CRM for sales teams',
  description: 'Meet the thinking behind Mergedialix, a mobile CRM that connects Android business calls, lead history and follow-ups for sales teams.',
};

const chapters = [
  ['story', 'Our story'],
  ['purpose', 'Mission & vision'],
  ['values', 'Core values'],
  ['work', 'What we do'],
  ['difference', 'Why Mergedialix'],
  ['leadership', 'Leadership'],
  ['milestones', 'Milestones'],
  ['approach', 'Our approach'],
  ['future', 'Looking ahead'],
] as const;

const milestones = [
  ['15 Dec 2026', 'Lead management', 'We built the foundation for creating, assigning and updating leads, with a record of who made each change.'],
  ['20 Dec 2026', 'Android call sync', 'We brought business call sync, lead creation, follow-ups and reminders together on Android.'],
  ['25 Dec 2026', 'Shared lead distribution', 'We added round-robin assignment so teams can distribute new leads and CSV imports among active reps.'],
  ['26 Dec 2026', 'Reporting and pipelines', 'We added date-range reports, CSV exports, team alerts and a board with custom sales stages.'],
] as const;

function CallIllustration() {
  return <div aria-hidden="true" className={s.art}>
    <svg viewBox="0 0 500 420" fill="none">
      <defs>
        <linearGradient id="sim" x1="0" y1="0" x2=".9" y2="1">
          <stop stopColor="#538aff" /><stop offset=".52" stopColor="#2654e6" /><stop offset="1" stopColor="#172f9a" />
        </linearGradient>
        <linearGradient id="chip" x2="1" y2="1">
          <stop stopColor="#d8fff7" /><stop offset="1" stopColor="#5bdfc3" />
        </linearGradient>
        <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.1" fill="#7190d8" opacity=".4" />
        </pattern>
      </defs>
      <circle cx="250" cy="210" r="195" fill="url(#dots)" />
      {[120, 163, 193].map(r => <circle key={r} cx="250" cy="210" r={r} stroke="#96b1ed" opacity=".6" />)}
      <path d="M38 275Q238 96 455 129M77 88Q200 350 441 315" stroke="#446be6" strokeWidth="1.6" strokeDasharray="5 6" />
      <g transform="rotate(-13 250 210)" className={s.sim}>
        <path d="M166 117Q166 96 187 96H282L334 148V305Q334 326 313 326H187Q166 326 166 305Z" fill="#153599" transform="translate(-4 7)" />
        <path d="M166 117Q166 96 187 96H282L334 148V305Q334 326 313 326H187Q166 326 166 305Z" fill="url(#sim)" stroke="#83aaff" strokeWidth="2" />
        <path d="M191 151V123L211 144L231 123V151" stroke="white" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="211" cy="124" r="5" fill="#79f6d4" />
        <rect x="193" y="188" width="114" height="107" rx="19" fill="url(#chip)" />
        <path d="M228 188V216L217 227V256L228 267V295M272 188V216L283 227V256L272 267V295M193 221H222M193 261H222M277 221H307M277 261H307M228 216H272M228 267H272" stroke="#146988" strokeWidth="3" />
      </g>
      <circle cx="390" cy="78" r="8" fill="#244fe8" stroke="white" strokeWidth="4" />
      <circle cx="106" cy="307" r="9" fill="#0daa94" stroke="white" strokeWidth="4" />
    </svg>
    <span className={s.call}><Icon name="phone" size={22} />Business call</span>
    <span className={s.task}><Icon name="calendar" size={22} />Follow-up</span>
  </div>;
}

export default function AboutPage() {
  return <div className={s.page}>
    <header className={s.bar}>
      <Link href="/"><Brand /></Link>
      <nav aria-label="Main"><Link href="/">Home</Link><Link href="/about" aria-current="page">About us</Link><Link href="/contact">Contact us</Link></nav>
      <Link href="/login" className={s.login}>Log in <Icon name="arrow" size={16} /></Link>
    </header>
    <main>
      <section className={s.hero} id="introduction">
        <div className={s.heroInner}>
          <div>
            <p className={s.label}>About Mergedialix</p>
            <h1>Every sales call deserves <em>a next step.</em></h1>
            <p>We build mobile CRM software for small and midsize sales teams. Mergedialix connects business calls made on an Android phone and its existing SIM with the lead, the conversation and the next follow-up.</p>
            <Link className={s.primary} href="/demo">Explore the demo <Icon name="arrow" /></Link>
          </div>
          <CallIllustration />
        </div>
      </section>
      <div className={s.body}>
        <nav aria-label="About us sections" className={s.contents}>
          <p className={s.label}>On this page</p>
          {chapters.map(([id, title]) => <a key={id} href={'#' + id}>{title}</a>)}
        </nav>
        <div className={s.article}>
          <section id="story">
            <h2>Our story &amp; journey</h2>
            <p>A customer asks for a call on Friday. The call ends, the rep moves on, and the promise is somewhere in a notebook or a chat. By Friday, who remembers what the customer needed?</p>
            <p>That everyday handoff shaped Mergedialix. We started with a shared lead record, then connected it to the phone sales reps already use. As the product grew, we added a team dashboard so managers could see where a conversation needed attention.</p>
          </section>
          <section id="purpose">
            <h2>Mission &amp; vision</h2>
            <div className={s.pair}>
              <div><h3>Our mission</h3><p>Help sales reps keep their promises by making it easy to record a conversation, agree on the next step and follow through.</p></div>
              <div><h3>Our vision</h3><p>A small sales team should be able to give every customer a consistent experience, even when the person handling the account changes.</p></div>
            </div>
          </section>
          <section id="values">
            <h2>Our core values</h2>
            <dl className={s.rows}>
              <div><dt>Respect for privacy</dt><dd>Business call sync requires permission. Reps can exclude personal numbers, and access to work records depends on each person’s role.</dd></div>
              <div><dt>Accountability</dt><dd>Make ownership visible. A handoff should tell the next rep who handled the lead and what changed.</dd></div>
              <div><dt>Honest reporting</dt><dd>Describe what the data shows. A gap in logged calls can mean a sync delay, so our alerts explain that limitation.</dd></div>
            </dl>
          </section>
          <section id="work">
            <h2>What we do</h2>
            <div className={s.products}>
              <div><Icon name="phone" /><h3>Android calling</h3><p>Reps open their phone’s dialler from a lead. With sync enabled, matching business calls appear in the lead’s history.</p></div>
              <div><Icon name="leads" /><h3>Lead management</h3><p>Import a CSV, assign leads by hand or in rotation, and move each opportunity through your own sales stages.</p></div>
              <div><Icon name="calendar" /><h3>Follow-ups</h3><p>Record a call outcome and schedule the next conversation. The calendar brings upcoming and overdue tasks into view.</p></div>
              <div><Icon name="chart" /><h3>Team reporting</h3><p>Managers can review calls, talk time and pending follow-ups by rep and date range, then export the results to CSV.</p></div>
            </div>
          </section>
          <section id="difference">
            <h2>Why Mergedialix?</h2>
            <p className={s.highlight}>Keep the number your customers already know.</p>
            <p>Your team can use its existing Android phones and SIMs without setting up virtual numbers. When a customer calls back, the rep can open the lead’s timeline, see the last conversation and pick up where it ended.</p>
            <dl className={s.facts}>
              <div><dt>3</dt><dd>Access roles</dd></div>
              <div><dt>2</dt><dd>Lead views</dd></div>
              <div><dt>Up to 50</dt><dd>Stages per pipeline</dd></div>
            </dl>
          </section>
          <section id="leadership">
            <h2>Leadership &amp; management</h2>
            <p>Our leadership responsibilities span three areas. Each one shapes how we serve the people making calls and the managers supporting them.</p>
            <dl className={s.rows}>
              <div><dt>Product direction</dt><dd>Set priorities around the work reps do every day, from finding a lead to scheduling the next conversation.</dd></div>
              <div><dt>Engineering &amp; quality</dt><dd>Keep the Android app and web dashboard working together, test access boundaries and review changes before release.</dd></div>
              <div><dt>Customer experience</dt><dd>Make setup clear for company admins, help teams adopt the workflow and bring recurring questions into product planning.</dd></div>
            </dl>
          </section>
          <section id="milestones">
            <h2>Achievements &amp; milestones</h2>
            <p>Highlights from our product development history.</p>
            <ol className={s.timeline}>
              {milestones.map(([date, title, detail]) => <li key={date}>
                <time dateTime={'2026-12-' + date.slice(0, 2)}>{date}</time>
                <div><h3>{title}</h3><p>{detail}</p></div>
              </li>)}
            </ol>
          </section>
          <section id="approach">
            <h2>Our business approach</h2>
            <p>We start with a specific customer task and trace it from the first tap on a phone to the manager’s view on the web. For example, when two reps receive leads at the same time, we test that each assignment lands with the right person and appears in the timeline.</p>
            <p>Before releasing changes, we check company boundaries, role permissions and common failure cases. We also test the dashboard at phone and desktop widths so teams can use it in the field and at a desk.</p>
          </section>
          <section id="future">
            <h2>Our future goals &amp; commitment</h2>
            <p>We want to bring more of the customer conversation into one lead history. We’re exploring connections with email, WhatsApp and other CRM systems. Our priority is to keep the next action clear as teams add more channels.</p>
            <p>As we expand, we’ll keep explaining what gets synced, who can see it and how teams can control access.</p>
          </section>
        </div>
      </div>
      <div className={s.cta}>
        <h2>Let’s build something great together.</h2>
        <p>Try a sample sales workflow or set up a workspace for your team.</p>
        <div><Link className={s.primary} href="/onboarding">Set up your workspace <Icon name="arrow" /></Link>
          <Link className={s.secondary} href="/demo">Try the demo</Link>
          <Link className={s.secondary} href="/contact">Contact us</Link></div>
      </div>
    </main>
    <footer className={s.bar}>
      <Link href="/"><Brand /></Link>
      <nav aria-label="Footer"><Link href="/">Home</Link><Link href="/careers">Careers</Link><Link href="/contact">Contact us</Link><Link href="/demo">Demo</Link><Link href="/login">Log in</Link></nav>
    </footer>
  </div>;
}
