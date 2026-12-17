import type { UserRole } from '@mergedialix/shared';

export interface TeamActivity {
  date: string;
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

export function teamActivityPath(date: string, cursor?: string) {
  const query = new URLSearchParams({ date, limit: '20' });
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
