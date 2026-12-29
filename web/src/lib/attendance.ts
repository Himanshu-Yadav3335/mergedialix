import type { AttendanceDay, AttendanceAction } from '@mergedialix/shared';
import { istInput } from './follow-ups';
import { talkTime } from './reports';

export function clock(iso: string | null) {
  return iso ? istInput(new Date(iso)).slice(11) : '—';
}

export function elapsed(seconds: number | null) {
  return seconds === null ? '—' : talkTime(seconds);
}

export function attendanceUrls(date: string, employeeId: string, cursor = '') {
  const month = new URLSearchParams({ month: date.slice(0, 7) });
  const team = new URLSearchParams({ date });
  if (employeeId) {
    month.set('employeeId', employeeId);
    team.set('employeeId', employeeId);
  }
  if (cursor) team.set('cursor', cursor);
  return { calendar: '/attendance?' + month, team: '/attendance/team?' + team, csv: '/attendance/export?' + month };
}

export function actions(day: AttendanceDay): AttendanceAction['action'][] {
  if (day.checkOut) return [];
  if (!day.checkIn) return ['check-in'];
  return [day.state === 'On break' ? 'end-break' : 'start-break', 'check-out'];
}

export function monthTotals(days: AttendanceDay[]) {
  return {
    present: days.filter(d => d.checkIn).length,
    absent: days.filter(d => d.state === 'Absent').length,
    late: days.filter(d => d.late).length,
    work: days.reduce((sum, d) => sum + (d.workSeconds ?? 0), 0),
    incomplete: days.filter(d => d.state === 'Incomplete').length,
  };
}
