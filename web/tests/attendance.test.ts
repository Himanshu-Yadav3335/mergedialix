import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { AttendanceDay } from '@mergedialix/shared';
import { actions, attendanceUrls, clock, elapsed, monthTotals } from '../src/lib/attendance';

const empty: AttendanceDay = { date: '2026-12-29', state: 'Not checked in', late: false,
  checkIn: null, checkOut: null, breakSeconds: null, workSeconds: null, version: 0 };
const working: AttendanceDay = { ...empty, state: 'Working', checkIn: '2026-12-29T04:00:00Z',
  workSeconds: 3600, breakSeconds: 0, late: true, version: 1 };

test('work and break controls match the current shift', () => {
  assert.deepEqual(actions(empty), ['check-in']);
  assert.deepEqual(actions(working), ['start-break', 'check-out']);
  assert.deepEqual(actions({ ...working, state: 'On break' }), ['end-break', 'check-out']);
  assert.deepEqual(actions({ ...working, state: 'Checked out', checkOut: '2026-12-29T05:00:00Z' }), []);
});
test('attendance displays India time and distinguishes missing duration from zero', () => {
  assert.equal(clock(working.checkIn), '09:30');
  assert.equal(clock(null), '—');
  assert.equal(elapsed(null), '—');
  assert.equal(elapsed(0), '00:00:00');
  assert.equal(elapsed(90000), '25:00:00');
});
test('attendance counts late arrivals as present and excludes incomplete hours', () => {
  assert.deepEqual(monthTotals([working, { ...empty, state: 'Absent' },
    { ...working, late: false, state: 'Incomplete', workSeconds: null }]),
  { present: 2, absent: 1, late: 1, work: 3600, incomplete: 1 });
});
test('employee and date filters apply to reports and the monthly export ignores paging', () => {
  const urls = attendanceUrls('2028-02-29', 'employee', 'cursor');
  assert.equal(urls.calendar, '/attendance?month=2028-02&employeeId=employee');
  assert.equal(urls.team, '/attendance/team?date=2028-02-29&employeeId=employee&cursor=cursor');
  assert.equal(urls.csv, '/attendance/export?month=2028-02&employeeId=employee');
  assert.equal(attendanceUrls('2028-02-29', '').csv, '/attendance/export?month=2028-02');
});
