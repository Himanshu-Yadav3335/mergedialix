import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { billingActionSchema, seatPrice } from '@mergedialix/shared';
import { estimate } from '../src/lib/pricing';

test('all checkout totals match public team estimates', () => {
  for (const plan of ['Starter', 'Growth'] as const) {
    for (const cycle of ['monthly', 'annual'] as const) {
      assert.equal(estimate(plan, 4, cycle)?.total, seatPrice(plan, cycle) * 4);
      assert.ok(billingActionSchema.safeParse({ action: 'change', plan, cycle, seats: 4 }).success);
    }
  }
});

test('billing rejects custom prices, unknown subscriptions and fractional seats', () => {
  const input = { action: 'start', plan: 'Starter', cycle: 'monthly', seats: 1 };
  for (const extra of [{ price: 1 }, { seats: 1.2 }, { plan: 'Enterprise' }, { subscriptionId: 'sub_B' }]) {
    assert.equal(billingActionSchema.safeParse({ ...input, ...extra }).success, false);
  }
});
