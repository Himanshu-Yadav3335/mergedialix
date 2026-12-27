import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { candidateSchema, openingSchema } from '@mergedialix/shared';

test('opening form accepts internships and rejects blank public descriptions', () => {
  const job = { title: 'Intern', location: 'Remote', kind: 'Internship', description: 'Develop mobile tools.' };
  assert.ok(openingSchema.safeParse(job).success);
  assert.equal(openingSchema.safeParse({ ...job, description: ' ' }).success, false);
});
test('application form normalizes email and requires consent', () => {
  const fields = { name: ' Asha ', email: ' Asha@EXAMPLE.com ', consent: true };
  assert.equal(candidateSchema.parse(fields).email, 'asha@example.com');
  assert.equal(candidateSchema.safeParse({ ...fields, consent: false }).success, false);
  assert.equal(candidateSchema.safeParse({ ...fields, note: 'x'.repeat(1501) }).success, false);
});
