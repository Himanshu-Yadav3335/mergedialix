import type { UserRole } from '@mergedialix/shared';

export const emptyFilters = { name: '', statusId: '', ownerId: '', source: '', tag: '', phone: '' };
export type LeadFilters = typeof emptyFilters;
export type FilterKey = keyof LeadFilters;

export function activeKeys(filters: LeadFilters) {
  return (Object.keys(emptyFilters) as FilterKey[]).filter(key => filters[key].trim());
}

export function leadListPath(filters: LeadFilters, cursor: string | null) {
  const params = new URLSearchParams({ limit: '20' });
  for (const key of activeKeys(filters)) params.set(key, filters[key].trim());
  if (cursor) params.set('cursor', cursor);
  return '/leads?' + params;
}

export function canDeleteLead(role: UserRole) {
  return role === 'manager' || role === 'admin';
}
