import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { contactSchema } from '@mergedialix/shared';
import { enquiry, estimate, teamSize } from '../src/lib/pricing';

test('Only whole team sizes within the calculator range are accepted', () => {
  for (const raw of ['', '0', '1.5', '-1', '1e2', '10000']) assert.equal(teamSize(raw), null);
  assert.equal(teamSize('1'), 1);
  assert.equal(teamSize('9999'), 9999);
  assert.throws(() => estimate('Growth', 1.5, 'monthly'), RangeError);
});

for (const [plan, rate] of [['Starter', 299], ['Growth', 499]] as const) {
  test(plan + ' charges ten months for a year', () => {
    assert.equal(estimate(plan, 1, 'monthly')?.total, rate);
    assert.equal(estimate(plan, 5, 'monthly')?.total, rate * 5);
    assert.deepEqual(estimate(plan, 5, 'annual'), { perUser: rate * 10, total: rate * 50, annualSavings: rate * 10 });
  });
}

test('Enterprise enquiries have no fixed price', () => {
  assert.equal(estimate('Enterprise', 100, 'annual'), null);
  assert.equal(enquiry('Enterprise', 1, 'monthly'), 'Enterprise · 1 user · Monthly · Custom quote');
});

test('A quote alone or with the maximum note fits the sales contact form', () => {
  const quote = enquiry('Growth', 5, 'annual');
  assert.equal(quote, 'Growth · 5 users · Annual · ₹24,950 per year before tax');
  for (const message of [quote, quote + '\n\n' + 'x'.repeat(2998 - quote.length)]) {
    assert.equal(contactSchema.parse({ name: 'Example', email: 'example@example.com', topic: 'Sales & demos', message, website: '' }).message, message);
  }
});
