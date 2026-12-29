import Link from 'next/link';
import { PublicFooter } from '@/components/public-footer';
import { Brand, Icon } from '@/components/workspace-icons';
import { Pricing } from './pricing';
import s from './pricing.module.css';

export const metadata = {
  title: 'CRM pricing for sales teams in India | Mergedialix',
  description: 'Compare Starter, Growth and Enterprise plans. Calculate your monthly or annual team cost in rupees and try Mergedialix with sample leads.',
};

const questions = [
  ['Who counts as a user?', 'Count each person who needs a login, including sales reps, managers and admins. Your customers and leads do not count as users.'],
  ['How does annual billing work?', 'Starter and Growth cost ten times the monthly rate for twelve months of access. The annual total is paid upfront. The monthly equivalent is rounded for comparison.'],
  ['What does the free demo include?', 'Explore a sample workspace, log a fictional call and schedule a follow-up. You can try it without signing up. Refreshing the demo resets your changes.'],
  ['Does the price cover phone calls?', 'Your team makes calls using Android phones and existing SIMs. Carrier charges and mobile data are separate. Call syncing requires permission on the device.'],
  ['What happens when I request a plan?', 'Your enquiry goes to our team with the selected plan, user count and billing preference. We’ll confirm the scope, applicable taxes and next steps by email. Sending an enquiry does not start a subscription or charge you.'],
];

export default function PricingPage() {
  return <div className={s.page}>
    <header className={s.bar}>
      <Link href="/"><Brand /></Link>
      <nav aria-label="Main"><Link href="/">Home</Link><Link href="/pricing" aria-current="page">Pricing</Link>
        <Link href="/about">About us</Link><Link href="/contact">Contact us</Link></nav>
      <Link className={s.login} href="/login">Log in <Icon name="arrow" size={16}/></Link>
    </header>
    <main>
      <div className={s.sky}>
        <section className={s.hero} aria-labelledby="pricing-title">
          <h1 id="pricing-title">Pricing for <span>your team.</span></h1>
          <p>Count everyone who needs a login. See the full team cost in rupees.</p>
        </section>
        <Pricing />
      </div>
      <section className={s.faq}>
        <div><h2>Pricing questions</h2><Link href="/contact">Ask our team <Icon name="arrow" size={17}/></Link></div>
        <div>{questions.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>
    </main>
    <PublicFooter />
  </div>;
}
