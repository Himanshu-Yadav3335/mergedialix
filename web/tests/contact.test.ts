import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { CONTACT_TOPICS, contactSchema } from '@mergedialix/shared';

const sample = { name: ' Maya ', email: ' Visitor@Example.com ', message: ' How do I start? ', topic: 'Sales & demos' };

test('enquiries work without phone or company for every displayed topic', () => {
  for (const topic of CONTACT_TOPICS) {
    const value = contactSchema.parse({ ...sample, topic });
    assert.equal(value.email, 'visitor@example.com');
    assert.equal(value.name, 'Maya');
    assert.equal(value.message, 'How do I start?');
  }
});

test('contact form checks optional phone, topic, message and sender', () => {
  assert.equal(contactSchema.parse({ ...sample, phone: '9876543210' }).phone, '+919876543210');
  for (const invalid of [{ phone: 'no' }, { email: 'bad' }, { topic: '' }, { message: '  ' }, { name: ' ' }]) {
    assert.equal(contactSchema.safeParse({ ...sample, ...invalid }).success, false);
  }
});
