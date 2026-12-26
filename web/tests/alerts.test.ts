import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { alertCount, alertTarget, repAlertLink, taskAlertLink } from '../src/lib/alerts';

test('the bell counts all alerts rather than just the current preview', () => {
  const data = { asOf: '', overdueCount: 113, inactiveCount: 8, since: null, nextRep: null, inactive: [], overdue: [] };
  assert.equal(alertCount(data), 121);
  assert.equal(alertCount({ ...data, overdueCount: 0, inactiveCount: 0 }), 0);
});

test('alert links target a task or rep and reject invalid IDs', () => {
  const id = 'abcdef123456789012345678';
  assert.equal(alertTarget(id), id);
  assert.equal(taskAlertLink(id), '/dashboard/follow-ups?due=overdue&taskId=' + id);
  assert.equal(repAlertLink(id), '/dashboard/team?repId=' + id);
  for (const invalid of [null, 'invalid', id + '&role=admin']) assert.equal(alertTarget(invalid), '');
});
