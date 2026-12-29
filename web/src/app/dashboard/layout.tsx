'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AuthUserSummary, BillingAccess } from '@mergedialix/shared';
import { AlertBell } from '@/components/alert-bell';
import { Brand, Icon } from '@/components/workspace-icons';
import { apiFetch, logout, refreshSession } from '@/lib/api';
import { canViewTeam } from '@/lib/reports';
import { UserContext } from '@/lib/user-context';

const links = [
  ['/dashboard', 'Overview', 'overview', 'Home'],
  ['/dashboard/welcome', 'Workspace setup', 'setup', 'Setup'],
  ['/dashboard/leads', 'Leads', 'leads', 'Leads'],
  ['/dashboard/follow-ups', 'Follow-ups', 'calendar', 'Tasks'],
  ['/dashboard/attendance', 'Attendance', 'clock', 'Time'],
  ['/dashboard/team', 'Team activity', 'chart', 'Team'],
  ['/dashboard/analytics', 'Sales analytics', 'chart', 'Analytics'],
  ['/dashboard/leads/import', 'Import CSV', 'import', 'Import'],
  ['/dashboard/members', 'Members', 'members', 'Users'],
  ['/dashboard/recruitment', 'Recruitment', 'members', 'Hiring'],
  ['/dashboard/billing', 'Billing', 'billing', 'Billing'],
] as const;

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [error, setError] = useState('');
  const [hiring, setHiring] = useState(false);
  const [access, setAccess] = useState<BillingAccess>();

  useEffect(() => {
    if (!user) return;
    let current = true;
    const update = () => {
      apiFetch<BillingAccess>('/billing/access')
        .then(result => { if (current) setAccess(result); }).catch(() => undefined);
    };
    update();
    window.addEventListener('billing-updated', update);
    return () => { current = false; window.removeEventListener('billing-updated', update); };
  }, [user, pathname]);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    apiFetch<{ enabled: boolean }>('/recruitment/access')
      .then(result => setHiring(result.enabled)).catch(() => setHiring(false));
  }, [user]);

  useEffect(() => {
    refreshSession()
      .then(session => {
        if (session) setUser(session.user);
        else router.replace('/login');
      })
      .catch((err: Error) => setError(err.message));
  }, [router]);

  async function handleLogout() {
    await logout().catch(() => undefined);
    router.replace('/login');
  }

  if (error) return <p role="alert" className="p-6 text-sm text-red-600">{error}</p>;
  if (!user) return <p role="status" className="p-6 text-sm text-slate-600">Loading workspace…</p>;

  const active = links.filter(([url]) => pathname === url || pathname.startsWith(url + '/')).at(-1);
  return (
    <UserContext.Provider value={user}>
      <aside className="border-b border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-5 py-4 lg:py-7">
          <Link href="/dashboard" className="mr-auto"><Brand /></Link>
          {access?.growth !== false && <AlertBell />}
          <button onClick={handleLogout} aria-label="Log out" className="p-2 text-slate-600 lg:hidden"><Icon name="logout" /></button>
        </div>
        <div className="hidden px-6 pt-5 pb-3 text-[11px] font-semibold tracking-widest text-slate-500 uppercase lg:block">Workspace</div>
        <nav aria-label="Workspace" className="flex gap-1 overflow-x-auto px-2 pb-2 sm:px-3 sm:pb-3 lg:flex-col lg:overflow-y-auto">
          {links.map(([href, title, icon, short]) => {
            if ((href === '/dashboard/welcome' || icon === 'billing') && user.role !== 'admin') return null;
            if (access?.growth === false && (icon === 'chart' || icon === 'clock')) return null;
            if (icon === 'chart' && !canViewTeam(user.role)) return null;
            if (icon === 'members' && user.role !== 'admin') return null;
            if (href === '/dashboard/recruitment' && !hiring) return null;
            return (
              <Link key={href} href={href} aria-label={title} aria-current={active?.[0] === href ? 'page' : undefined}
                className="flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 aria-[current=page]:bg-blue-50 aria-[current=page]:font-semibold aria-[current=page]:text-blue-700 sm:flex-none sm:flex-row sm:gap-2 sm:px-3 sm:py-2.5 sm:text-sm lg:gap-3 lg:py-3">
                <Icon name={icon} />
                <span className="sm:hidden">{short}</span>
                <span className="hidden sm:inline">{title}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto hidden items-center gap-3 border-t border-slate-100 p-5 lg:flex">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800">
            {user.name.split(' ').slice(0, 2).map(word => word[0]).join('').toUpperCase()}
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="text-xs text-slate-500 capitalize">{user.role}</p>
          </div>
          <button onClick={handleLogout} aria-label="Log out" title="Log out" className="p-1 text-slate-500 hover:text-blue-700"><Icon name="logout" /></button>
        </div>
      </aside>
      <div className="lg:ml-60">
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-7 lg:py-9 xl:px-10">
          {user.role === 'admin' && access?.reminder && pathname !== '/dashboard/billing' &&
            <Link className="mb-5 block rounded-xl bg-amber-50 p-4 text-sm text-amber-900" href="/dashboard/billing">
              Test billing · {access.reminder} <strong>Review billing →</strong>
            </Link>}
          {children}
        </main>
      </div>
    </UserContext.Provider>
  );
}
