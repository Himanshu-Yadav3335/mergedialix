import Link from 'next/link';
import { Brand, Icon } from '@/components/workspace-icons';
import { Openings } from './openings';
import s from './careers.module.css';

export const metadata = {
  title: 'Careers at Mergedialix | Jobs and internships',
  description: 'Explore jobs and internships at Mergedialix and help sales teams follow up on every call.',
};

export default function Careers() {
  return <div className={s.page}>
    <header className={s.bar}>
      <Link href="/"><Brand /></Link>
      <nav aria-label="Main"><Link href="/about">About us</Link><Link aria-current="page" href="/careers">Careers</Link><Link href="/contact">Contact us</Link></nav>
      <Link className={s.link} href="/login">Log in <Icon name="arrow" size={16} /></Link>
    </header>
    <main>
      <div className={s.sky}>
        <section className={s.hero}>
          <div>
            <p className={s.label}>Careers at Mergedialix</p>
            <h1>Build what comes <em>after the call.</em></h1>
            <p>We help sales teams turn phone calls into clear next steps. Join us in connecting the Android dialler, customer history and follow-up tasks in one workspace.</p>
            <Link className={s.button} href="#openings">Explore openings <span aria-hidden="true">↓</span></Link>
          </div>
          <div className={s.art} aria-hidden="true">
            <svg viewBox="0 0 420 320" fill="none">
              <circle cx="207" cy="161" r="150" stroke="#91aef8" strokeDasharray="4 7" />
              <circle cx="207" cy="161" r="110" fill="#ffffff70" stroke="white"/>
              <path d="M54 97H180Q210 97 210 127V201Q210 230 240 230H373" stroke="white" strokeWidth="14"/>
              <path d="M54 97H180Q210 97 210 127V201Q210 230 240 230H373" stroke="#2458ec" strokeWidth="3" strokeDasharray="6 5"/>
              <circle cx="210" cy="158" r="34" fill="#214bea"/>
              <g stroke="white" strokeWidth="4" strokeLinecap="round">
                {[8,23,35,18,9].map((n,i) => <path key={n} d={'M' + (194 + i*8) + ' ' + (158-n/2) + 'v' + n}/>)}
              </g>
            </svg>
            <div><Icon name="phone" /><span>Customer call<small>Android</small></span></div>
            <div><Icon name="calendar" /><span>Follow-up scheduled<small>Team workspace</small></span></div>
          </div>
        </section>
      </div>
      <section id="openings" className={s.section}>
        <p className={s.label}>Jobs &amp; internships</p>
        <h2>Current openings</h2>
        <Openings />
      </section>
    </main>
    <footer className={s.bar}><Link href="/"><Brand /></Link><Link className={s.link} href="/about">Meet Mergedialix <Icon name="arrow" size={16}/></Link></footer>
  </div>;
}
