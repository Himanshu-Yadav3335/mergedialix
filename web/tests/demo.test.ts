import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { sampleLeads, updateLead } from '../src/lib/demo';

test('sample call changes the outcome without changing the reset data', () => {
  const lead = sampleLeads[0]!;
  const called = updateLead(lead, { type: 'call', outcome: 'Interested' });
  assert.equal(called.calls, 1);
  assert.equal(called.outcome, 'Interested');
  assert.equal(lead.calls, 0);
  assert.equal(lead.outcome, 'New');
});

test('a follow-up can be scheduled, rescheduled and completed', () => {
  const today = updateLead(sampleLeads[0]!, { type: 'schedule', day: 'Today' });
  const later = updateLead(today, { type: 'schedule', day: 'Tomorrow' });
  assert.equal(today.callback, 'Today');
  assert.equal(later.callback, 'Tomorrow');
  assert.equal(updateLead(later, { type: 'complete' }).callback, null);
});

test('logging an unanswered call preserves an existing callback', () => {
  const called = updateLead(sampleLeads[1]!, { type: 'call', outcome: 'No answer' });
  assert.equal(called.calls, 3);
  assert.equal(called.callback, 'Today');
  assert.equal(called.outcome, 'No answer');
});
