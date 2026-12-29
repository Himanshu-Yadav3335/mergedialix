import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupProgress } from '../src/lib/setup-progress';

const initial = { companyName: 'Example', hasTeammate: false, hasLead: false, hasSyncedCall: false, hasFollowUp: false };

test('registration completes the profile and leaves four actions', () => {
  const progress = setupProgress(initial);
  assert.equal(progress.completed, 1);
  assert.equal(progress.percent, 20);
  assert.equal(progress.next?.id, 'team');
  assert.equal(setupProgress({ ...initial, companyName: ' ' }).next?.id, 'profile');
});

test('progress recognizes work in any order without inferring call sync', () => {
  const state = { ...initial, hasLead: true, hasFollowUp: true };
  assert.equal(setupProgress(state).percent, 60);
  assert.equal(setupProgress({ ...state, hasTeammate: true }).next?.id, 'sync');
});

test('full completion has no remaining step', () => {
  const progress = setupProgress({ companyName: 'Example', hasTeammate: true, hasLead: true, hasSyncedCall: true, hasFollowUp: true });
  assert.equal(progress.percent, 100);
  assert.equal(progress.next, undefined);
});
