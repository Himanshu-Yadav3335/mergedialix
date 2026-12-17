import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { canViewTeam, indiaDate, talkTime, teamActivityPath } from '../src/lib/reports';

test('only managers and admins can open the team view', () => {
  assert.equal(canViewTeam('rep'), false);
  assert.equal(canViewTeam('manager'), true);
  assert.equal(canViewTeam('admin'), true);
});

test('the reporting day changes at midnight in India', () => {
  assert.equal(indiaDate(new Date('2026-12-31T18:29:59Z')), '2026-12-31');
  assert.equal(indiaDate(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
});

test('talk time preserves hours past midnight', () => {
  assert.equal(talkTime(0), '00:00:00');
  assert.equal(talkTime(90061), '25:01:01');
});

test('pagination keeps the selected date and omits an absent cursor', () => {
  const first = '/reports/team-activity?date=2026-12-17&limit=20';
  assert.equal(teamActivityPath('2026-12-17'), first);
  assert.equal(teamActivityPath('2026-12-17', 'abc'), first + '&cursor=abc');
});
