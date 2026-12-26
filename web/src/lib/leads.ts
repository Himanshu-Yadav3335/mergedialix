'use client';

import { useEffect, useState } from 'react';
import type {
  LeadStatusListResponse,
  LeadStatusResponse,
  UserListResponse,
  UserResponse,
} from '@mergedialix/shared';
import { ApiError, apiFetch } from './api';
import { useUser } from './user-context';

export const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none';
export const buttonClass =
  'rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60';

export function errorText(error: unknown): string {
  if (error instanceof ApiError && Array.isArray(error.details)) {
    const details = error.details as { path: string; message: string }[];
    return details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join('; ');
  }
  return error instanceof Error ? error.message : 'Something went wrong';
}

/** Lead statuses, plus the users a manager or admin can pick as owner (first 100). */
export function useLeadOptions() {
  const { role } = useUser();
  const [statuses, setStatuses] = useState<LeadStatusResponse[]>([]);
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<LeadStatusListResponse>('/lead-statuses')
      .then((res) => setStatuses(res.items))
      .catch((err) => setError(errorText(err)));
    if (role !== 'rep') {
      apiFetch<UserListResponse>('/users?isActive=true&limit=100')
        .then((res) => setUsers(res.items))
        .catch((err) => setError(errorText(err)));
    }
  }, [role]);

  return { statuses, setStatuses, users, error };
}
