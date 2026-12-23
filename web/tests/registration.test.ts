import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { registrationSchema, completeRegistrationSchema } from '@mergedialix/shared';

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
