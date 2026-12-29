'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Icon } from '@/components/workspace-icons';
import { plans, enquiry, estimate, inr, maxUsers, teamSize, type Billing, type Plan } from '@/lib/pricing';
import { ContactForm } from '../contact/contact-form';
import s from './pricing.module.css';

const descriptions = {
  Starter: 'For reps managing calls and follow-ups.',
  Growth: 'For managers coaching a sales team.',
  Enterprise: 'For teams with a complex rollout.',
};
const highlights = {
  Starter: ['Android SIM call sync', 'Lead import and assignment', 'Sales pipeline and follow-ups'],
  Growth: ['Everything in Starter', 'Team activity and sales analytics', 'Attendance and break tracking', 'Leaderboards and CSV reports'],
  Enterprise: ['Everything in Growth', 'Discuss team structure and access', 'Plan your rollout with sales'],
};
const features = [
  ['Lead management and CSV import', 0], ['SIM call history and sync', 0],
  ['Custom pipeline stages', 0], ['Follow-up calendar', 0],
  ['Team activity and alerts', 1], ['Conversion trends and rep rankings', 1],
  ['Attendance and breaks', 1], ['Sales and attendance CSV reports', 1],
  ['Custom rollout discussion', 2],
] as const;

function PlanMark({ index }: { index: number }) {
  return <svg aria-hidden="true" width="38" height="38" viewBox="0 0 40 40" fill="currentColor">
    {Array.from({ length: index + 1 }, (_, i) => <path key={i}
      transform={'translate(0 ' + (5 * index - 10 * i) + ')'} opacity={1 - (index - i) * .29}
      d="M2 18.5 18 10q2-1 4 0l16 8.5q2 1.5 0 3L22 30q-2 1-4 0L2 21.5q-2-1.5 0-3Z"/>)}
  </svg>;
}

export function Pricing() {
  const [billing, setBilling] = useState<Billing>('monthly');
  const [raw, setRaw] = useState('5');
  const [plan, setPlan] = useState<Plan | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const users = teamSize(raw);
  const annual = billing === 'annual';
  const period = annual ? 'year' : 'month';
  const team = users === 1 ? '1 user' : users + ' users';

  function request(name: Plan) {
    if (!users) return;
    setPlan(name);
    dialog.current?.showModal();
  }

  return <div className={s.wrap}>
    <div className={s.controls}>
      <div className={s.people}>
        <label htmlFor="users">Team size</label>
        <div className={s.stepper}>
          <button aria-label="Remove one user" disabled={users === 1} onClick={() => setRaw(String(Math.max(1, (users ?? 1) - 1)))}>−</button>
          <input id="users" type="text" inputMode="numeric" value={raw} aria-invalid={!users}
            aria-describedby={!users ? 'size-error' : undefined} onChange={e => setRaw(e.target.value)}
            onBlur={() => { if (users) setRaw(String(users)); }}/>
          <button aria-label="Add one user" disabled={users === maxUsers} onClick={() => setRaw(String((users ?? 0) + 1))}>+</button>
        </div>
      </div>
      <div className={s.cycle} role="group" aria-label="Billing cycle">
        <button aria-pressed={!annual} onClick={() => setBilling('monthly')}>Monthly</button>
        <button aria-pressed={annual} onClick={() => setBilling('annual')}>Annual <span>2 months free</span></button>
      </div>
    </div>
    {!users && <p role="alert" id="size-error" className={s.error}>Enter a whole number from 1 to 9,999. For larger teams, <Link href="/contact">contact sales</Link>.</p>}
    <div className={s.cards} aria-live="polite">
      {plans.map((name, index) => {
        const price = estimate(name, users ?? 1, billing);
        return <article key={name} className={s.card} data-plan={name}>
          <div className={s.title}><PlanMark index={index}/><h2>{name}</h2>
            {index === 1 && <span>Team pick</span>}</div>
          <p>{descriptions[name]}</p>
          <div className={s.price}>
            <strong>{price ? inr(price.perUser) : 'Custom'}</strong>
            {price && <span>/ user / {period}</span>}
          </div>
          <div className={s.total}>
            {!users ? <b>Enter your team size</b> : price ? <>
              <b>{inr(price.total)} / {period} for {team}</b>
              <small>{annual ? 'Save ' + inr(price.annualSavings) + ' a year' : 'Save ' + inr(price.annualSavings) + ' with annual billing'}</small>
              {annual && <small>≈ {inr(price.total / 12)} / month for your team</small>}
            </> : <><b>Quote for {team}</b><small>Based on your rollout needs</small></>}
          </div>
          <button className={s.cta} disabled={!users} onClick={() => request(name)}>
            {price ? 'Request ' + name : 'Talk to sales'} <Icon name="arrow" size={17}/></button>
          <ul>{highlights[name].map(item => <li key={item}><span aria-hidden="true">✓</span>{item}</li>)}</ul>
        </article>;
      })}
    </div>
    <p className={s.note}>Estimates in INR before applicable taxes. {annual && 'Annual totals are paid upfront. '}Request a quote to confirm pricing. No payment is taken here.</p>
    <div className={s.demo}>
      <div><h2>Try Mergedialix for free</h2><p>Explore sample leads, calls and follow-ups without signing up.</p></div>
      <Link href="/demo">Open free demo <Icon name="arrow" size={17}/></Link>
    </div>
    <section className={s.compare} aria-labelledby="compare">
      <h2 id="compare">Compare plans</h2>
      <table aria-labelledby="compare">
        <thead><tr><th scope="col">Features</th>{plans.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>{features.map(([label, min]) => <tr key={label}><th scope="row">{label}</th>
          {plans.map((name, i) => <td key={name}><span aria-hidden="true">{i >= min ? '✓' : '—'}</span>
            <span className="sr-only">{i >= min ? 'Included' : 'Not included'}</span></td>)}</tr>)}</tbody>
      </table>
    </section>
    <dialog ref={dialog} className={s.dialog} aria-label="Pricing enquiry" onClose={() => setPlan(null)}>
      <button aria-label="Close pricing enquiry" className={s.close} onClick={() => dialog.current?.close()}>×</button>
      {plan && users && <ContactForm quote={enquiry(plan, users, billing)}/>}
    </dialog>
  </div>;
}
