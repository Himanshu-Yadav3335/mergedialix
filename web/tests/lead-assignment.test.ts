import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createLeadSchema, importLeadsSchema } from '@mergedialix/shared';
import { assignmentInput, ROUND_ROBIN } from '../src/lib/lead-assignment';

const row = { name: 'Example', phone: '+14155552671' };
const ownerId = 'a'.repeat(24);

test('manual owner and default self selection keep existing request formats', () => {
  assert.deepEqual(assignmentInput(''), {});
  assert.deepEqual(assignmentInput(ownerId), { ownerId });
});

test('new lead and CSV share the same round-robin option and reject mixed modes', () => {
  const automatic = assignmentInput(ROUND_ROBIN);
  assert.deepEqual(automatic, { assignment: 'round-robin' });
  assert.equal(createLeadSchema.safeParse({ ...row, ...automatic }).success, true);
  assert.equal(importLeadsSchema.safeParse({ rows: [row], ...automatic }).success, true);
  assert.equal(createLeadSchema.safeParse({ ...row, ...automatic, ownerId }).success, false);
  assert.equal(importLeadsSchema.safeParse({ rows: [row], ...automatic, ownerId }).success, false);
  assert.equal(importLeadsSchema.safeParse({ rows: [{ ...row, ...automatic }] }).success, false);
});
