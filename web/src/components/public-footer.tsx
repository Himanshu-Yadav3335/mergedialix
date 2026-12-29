import Link from 'next/link';
import { Brand } from './workspace-icons';
import s from './public-footer.module.css';

const groups = [
  { title: 'Product', links: [['Features', '/#features'], ['Pricing', '/pricing'], ['Free demo', '/demo']] },
  { title: 'Company', links: [['About us', '/about'], ['Careers', '/careers'], ['Contact us', '/contact']] },
  { title: 'Account', links: [['Log in', '/login'], ['Company setup', '/onboarding']] },
] as const;

export function PublicFooter() {
  return <footer className={s.footer}>
    <div className={s.inner}>
      <div className={s.grid}>
        <div className={s.brand}>
          <Link href="/" aria-label="Mergedialix home"><Brand /></Link>
          <p>SIM calls, leads and follow-ups in one sales workspace.</p>
        </div>
        {groups.map(({ title, links }) => (
          <nav key={title} aria-label={title}>
            <strong>{title}</strong>
            {links.map(([label, href]) => (
              <Link key={href} href={href}>
                {label}
                {href === '/demo' && <span aria-hidden="true" className={s.arrow}>→</span>}
              </Link>
            ))}
          </nav>
        ))}
      </div>
      <div className={s.bottom}>
        <small>© {new Date().getFullYear()} Mergedialix</small>
        <Link href="/#faq">FAQs</Link>
      </div>
    </div>
  </footer>;
}
