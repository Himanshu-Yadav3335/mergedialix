'use client';

import { createContext, useContext } from 'react';
import type { AuthUserSummary } from '@mergedialix/shared';

export const UserContext = createContext<AuthUserSummary | null>(null);

export function useUser(): AuthUserSummary {
  const user = useContext(UserContext);
  if (!user) throw new Error('useUser must be used under /dashboard');
  return user;
}
