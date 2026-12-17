import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { dueInstant, istDay, istInput, monthGrid, taskTiming } from '../src/lib/follow-ups';

test('Monday-first grid handles leap days and month navigation across years', () => {
  assert.equal(monthGrid('2028-02').days.length, 29);
  assert.equal(monthGrid('2027-02').to, '2027-02-28');
  assert.equal(monthGrid('2027-02').blanks, 0);
  assert.equal(monthGrid('2026-11').blanks, 6);
  assert.equal(monthGrid('2026-12', 1).from, '2027-01-01');
  assert.equal(monthGrid('2027-01', -1).to, '2026-12-31');
});

test('IST rescheduling round trips independently of device timezone', () => {
  const time = new Date('2026-12-31T18:30:00.000Z');
  assert.equal(istDay(time), '2027-01-01');
  assert.equal(istInput(time), '2027-01-01T00:00');
  assert.equal(dueInstant(istInput(time)), time.toISOString());
});

test('agenda labels follow the API at the current instant and midnight IST', () => {
  const now = new Date('2026-12-31T18:29:00Z');
  assert.equal(taskTiming('2026-12-31T18:28:59Z', now), 'overdue');
  assert.equal(taskTiming(now.toISOString(), now), 'today');
  assert.equal(taskTiming('2026-12-31T18:30:00Z', now), 'upcoming');
});
