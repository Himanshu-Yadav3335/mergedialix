'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AuthUserSummary } from '@mergedialix/shared';
import { logout, refreshSession } from '@/lib/api';
import { UserContext } from '@/lib/user-context';
import { canViewTeam } from '@/lib/reports';

/** Protects every page under /dashboard. The API still enforces access on each request. */
export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    refreshSession()
      .then((session) => {
        if (session) setUser(session.user);
        else router.replace('/login');
      })
      .catch((err: Error) => setError(err.message));
  }, [router]);

  async function handleLogout() {
    await logout().catch(() => undefined);
    router.replace('/login');
  }

  if (error) return <p className="p-6 text-sm text-red-600">{error}</p>;
  if (!user) return <p className="p-6 text-sm text-slate-600">Loading…</p>;

  return (
    <UserContext.Provider value={user}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3">
        <nav className="flex items-center gap-4">
          <Link href="/dashboard" className="font-semibold">
            Mergedialix
          </Link>
          <Link href="/dashboard/leads" className="text-sm text-blue-600 hover:underline">
            Leads
          </Link>
          {canViewTeam(user.role) && (
            <Link href="/dashboard/team" className="text-sm text-blue-600 hover:underline">
              Team
            </Link>
          )}
        </nav>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-slate-600">
            {user.name} ({user.role})
          </span>
          <button onClick={handleLogout} className="font-medium text-blue-600 hover:underline">
            Log out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
    </UserContext.Provider>
  );
}
