import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { countdown, recordRequest, secondsUntilResend } from '../src/lib/registration-feedback';
import { registrationSchema, completeRegistrationSchema } from '@mergedialix/shared';

test('resend countdown follows the address across edits and allows corrections', () => {
  const history = recordRequest(new Map(), ' Owner@example.org ', 0);
  assert.equal(secondsUntilResend(history, 'owner@example.org', 0), 60);
  assert.equal(secondsUntilResend(history, 'OWNER@example.org', 59_999), 1);
  assert.equal(secondsUntilResend(history, 'owner@example.org', 60_000), 0);
  assert.equal(secondsUntilResend(history, 'other@example.org', 1), 0);
  assert.equal(countdown(60), '1:00');
  assert.equal(countdown(9), '0:09');
});

test('three requests wait for the 15-minute window and always respect the last minute', () => {
  const email = 'owner@example.org';
  const first = recordRequest(new Map(), email, 0);
  const second = recordRequest(first, email, 60_000);
  const third = recordRequest(second, email, 120_000);
  assert.equal(secondsUntilResend(third, email, 120_000), 780);
  assert.equal(secondsUntilResend(third, email, 900_000), 0);
  assert.equal(secondsUntilResend(recordRequest(second, email, 890_000), email, 900_000), 50);
  assert.equal(secondsUntilResend(recordRequest(third, email, 1_200_000), email, 1_200_000), 60);
});

const owner = { companyName: ' Example Sales ', name: ' Alex ', email: 'Alex@Example.org', phone: '+1 415 555 2671' };

test('registration normalizes owner details and rejects missing or invalid fields', () => {
  assert.deepEqual(registrationSchema.parse(owner), {
    companyName: 'Example Sales', name: 'Alex', email: 'alex@example.org', phone: '+14155552671',
  });
  for (const change of [{ companyName: ' ' }, { name: '' }, { email: 'bad' }, { phone: '' }]) {
    assert.equal(registrationSchema.safeParse({ ...owner, ...change }).success, false);
  }
});

test('company creation cannot change the verified address or supply a tenant', () => {
  const input = { token: 'sample', password: 'example-test-password' };
  assert.equal(completeRegistrationSchema.safeParse(input).success, true);
  for (const change of [{ email: owner.email }, { companyId: 'other' }, { password: 'short' }]) {
    assert.equal(completeRegistrationSchema.safeParse({ ...input, ...change }).success, false);
  }
});
