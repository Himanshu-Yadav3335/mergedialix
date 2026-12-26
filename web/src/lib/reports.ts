import type { ReportFilters, UserRole } from '@mergedialix/shared';

export interface TeamActivity {
  date: string;
  to: string;
  repCount: number;
  totals: Omit<TeamActivity['items'][number], 'name' | 'repId'>;
  nextCursor: string | null;
  items: {
    repId: string;
    name: string;
    callsMade: number;
    connectedCalls: number;
    talkTimeSeconds: number;
    missedCalls: number;
    followUpsDue: number;
  }[];
}

export function canViewTeam(role: UserRole) {
  return role === 'admin' || role === 'manager';
}

export const presets = ['Today', 'Yesterday', 'Last 7 days', 'Last 30 days'] as const;
export type Preset = typeof presets[number];

export function dateRange(preset: Preset, today = indiaDate()) {
  const ago = (days: number) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
  const offsets = { Today: 0, Yesterday: 1, 'Last 7 days': 6, 'Last 30 days': 29 };
  return { from: ago(offsets[preset]), to: preset === 'Yesterday' ? ago(1) : today };
}

function reportParams({ from, to, managerId, repId }: ReportFilters) {
  const query = new URLSearchParams({ from, to });
  if (managerId) query.set('managerId', managerId);
  if (repId) query.set('repId', repId);
  return query;
}

export function reportExportPath(filters: ReportFilters) {
  return '/reports/export?' + reportParams(filters);
}

export function teamActivityPath(date: string | ReportFilters, cursor?: string) {
  const query = typeof date === 'string' ? new URLSearchParams({ date }) : reportParams(date);
  query.set('limit', '20');
  if (cursor) query.set('cursor', cursor);
  return `/reports/team-activity?${query}`;
}

export function indiaDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

export function talkTime(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}
