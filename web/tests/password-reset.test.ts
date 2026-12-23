import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { resetInput } from '../src/lib/password-reset';

test('reset sends only token and matching password', () => {
  const data = new FormData();
  data.set('password', 'new-test-password');
  data.set('confirm', 'other-password');
  assert.throws(() => resetInput('example', data), /do not match/);
  data.set('confirm', 'new-test-password');
  assert.deepEqual(resetInput('example', data), { token: 'example', password: 'new-test-password' });
});

test('reset enforces minimum length and bcrypt byte limit', () => {
  const data = new FormData();
  data.set('password', 'short');
  assert.throws(() => resetInput('example', data), /12 characters/);
  data.set('password', 'é'.repeat(37));
  assert.throws(() => resetInput('example', data), /72 bytes/);
});
