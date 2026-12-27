import type { Metadata } from 'next';
import Link from 'next/link';
import { Brand, Icon } from '@/components/workspace-icons';
import { ContactForm } from './contact-form';
import s from './contact.module.css';

export const metadata: Metadata = {
  title: 'Contact Mergedialix | Sales, support and partnerships',
  description: 'Ask about setting up Mergedialix for your sales team, get product help or discuss a partnership.',
};

export default function ContactPage() {
  return <div className={s.page}>
    <header className={s.bar}>
      <Link href="/"><Brand /></Link>
      <nav aria-label="Main"><Link href="/">Home</Link><Link href="/about">About us</Link>
        <Link href="/contact" aria-current="page">Contact us</Link></nav>
      <Link href="/login" className={s.login}>Log in <Icon name="arrow" size={16} /></Link>
    </header>
    <main className={s.background}>
      <div className={s.wrap}>
        <div className={s.intro}>
          <p className={s.eyebrow}>Contact Mergedialix</p>
          <h1>How can <br />we <em>help?</em></h1>
          <p>Tell us about your sales team, ask a product question or suggest a partnership. We’ll reply by email.</p>
          <svg aria-hidden="true" className={s.plane} viewBox="0 0 390 128" fill="none">
            <path d="M2 95C80 125 150 51 121 40C88 27 72 138 212 83L269 57" stroke="#4469e5" strokeWidth="2" strokeLinecap="round" strokeDasharray="5 7" />
            <circle cx="6" cy="96" r="5" fill="#3963df"/>
            <circle cx="325" cy="64" r="62" fill="#d7e7ff"/>
            <path d="M261 50L379 14L338 114L313 75Z" fill="#2953dc"/>
            <path d="M261 50L379 14L310 66Z" fill="#5488ff"/>
            <path d="M310 66L379 14L312 91L296 110Z" fill="#173795"/>
            <path d="M296 110L319 72L331 83Z" fill="#62dcbc"/>
            <path d="M316 73L379 14L338 114Z" fill="#3265f6"/>
          </svg>
        </div>
        <ContactForm />
        <aside className={s.resources} aria-label="Quick links">
          <h2>Quick links</h2>
          <Link href="/demo"><Icon name="overview" />Explore a sample workspace<Icon name="arrow" size={16} /></Link>
          <Link href="/forgot-password"><Icon name="refresh" />Reset your password<Icon name="arrow" size={16} /></Link>
          <Link href="/#faq"><Icon name="leads" />Frequently asked questions<Icon name="arrow" size={16} /></Link>
        </aside>
      </div>
    </main>
    <footer className={s.bar}>
      <Link href="/"><Brand /></Link>
      <nav aria-label="Footer"><Link href="/">Home</Link><Link href="/about">About us</Link><Link href="/careers">Careers</Link><Link href="/onboarding">Get started</Link></nav>
    </footer>
  </div>;
}
