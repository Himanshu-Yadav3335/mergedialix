import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { canViewTeam, dateRange, reportExportPath, indiaDate, talkTime, teamActivityPath } from '../src/lib/reports';

test('presets count both endpoints and cross year and leap day boundaries', () => {
  assert.deepEqual(dateRange('Today', '2027-01-01'), { from: '2027-01-01', to: '2027-01-01' });
  assert.deepEqual(dateRange('Yesterday', '2027-01-01'), { from: '2026-12-31', to: '2026-12-31' });
  assert.deepEqual(dateRange('Last 7 days', '2027-01-01'), { from: '2026-12-26', to: '2027-01-01' });
  assert.deepEqual(dateRange('Last 30 days', '2028-03-29'), { from: '2028-02-29', to: '2028-03-29' });
});

test('CSV and paged reports retain the same filters without exporting a page cursor', () => {
  const filters = { from: '2026-12-01', to: '2026-12-10', managerId: 'm', repId: 'r' };
  const params = 'from=2026-12-01&to=2026-12-10&managerId=m&repId=r';
  assert.equal(teamActivityPath(filters, 'abc'), '/reports/team-activity?' + params + '&limit=20&cursor=abc');
  assert.equal(reportExportPath(filters), '/reports/export?' + params);
  assert.equal(reportExportPath({ ...filters, repId: '', managerId: '' }), '/reports/export?from=2026-12-01&to=2026-12-10');
});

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
