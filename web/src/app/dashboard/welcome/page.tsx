'use client';

import Link from 'next/link';
import { useUser } from '@/lib/user-context';
import { SetupGuide } from './setup-guide';
import { Icon } from '@/components/workspace-icons';
import s from './welcome.module.css';

export default function WelcomePage() {
  const user = useUser();
  return <section className={s.page}>
    <header className={s.hero}>
      <svg className={s.waves} aria-hidden="true" viewBox="0 0 520 160" preserveAspectRatio="none">
        {Array.from({ length: 14 }, (_, i) =>
          <path key={i} d={`M0 ${182 + i * 4} C 185 ${155 - i * 9} 265 ${240 - i * 4} 530 ${-20 + i * 10}`}/>)}
      </svg>
      <div>
        <p><Icon name="setup" size={17}/>{user.role === 'admin' ? 'Workspace setup' : 'Sales workspace'}</p>
        <h1>Welcome, {user.name}</h1>
      </div>
      <Link href="/dashboard">Sales overview <Icon name="arrow" size={17}/></Link>
    </header>
    {user.role === 'admin' && <SetupGuide />}
  </section>;
}
