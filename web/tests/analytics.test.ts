import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { analyticsPath, average, percent, validRange } from '../src/lib/analytics';

test('analytics exports preserve the chart interval, stage, manager and rep', () => {
  const filters = { from: '2026-01-01', to: '2026-12-31', interval: 'week' as const,
    stageId: 'a', repId: 'b', managerId: 'c' };
  assert.equal(analyticsPath(filters, true), analyticsPath(filters) + '&format=csv');
  assert.equal(analyticsPath(filters), '/reports/analytics?from=2026-01-01&to=2026-12-31&interval=week&stageId=a&repId=b&managerId=c');
  assert.ok(!analyticsPath({ ...filters, stageId: '' }).includes('stageId'));
});
test('averages and conversion distinguish missing denominators from zero outcomes', () => {
  assert.equal(average({ talkSeconds: 125, connected: 2 }), '00:01:03');
  assert.equal(average({ talkSeconds: 0, connected: 0 }), '—');
  assert.equal(percent(0, 0), '—');
  assert.equal(percent(0, 4), '0.0%');
  assert.equal(percent(1, 3), '33.3%');
});
test('range permits a leap year and rejects incomplete, reversed or longer periods', () => {
  assert.ok(validRange({ from: '2028-01-01', to: '2028-12-31' }));
  assert.ok(!validRange({ from: '2028-01-01', to: '2029-01-01' }));
  assert.ok(!validRange({ from: '', to: '2028-01-01' }));
  assert.ok(!validRange({ from: '2028-02-01', to: '2028-01-01' }));
});
