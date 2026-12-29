export const plans = ['Starter', 'Growth', 'Enterprise'] as const;
export type Plan = typeof plans[number];
export type Billing = 'monthly' | 'annual';

const rates = { Starter: 299, Growth: 499 };
export const maxUsers = 9999;
export const inr = (amount: number) => '₹' + amount.toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function teamSize(value: string) {
  const n = Number(value);
  return /^\d+$/.test(value) && n >= 1 && n <= maxUsers ? n : null;
}

export function estimate(plan: Plan, users: number, billing: Billing) {
  if (!Number.isInteger(users) || users < 1 || users > maxUsers) throw new RangeError('Invalid team size');
  if (plan === 'Enterprise') return null;
  const monthly = rates[plan];
  const perUser = billing === 'annual' ? monthly * 10 : monthly;
  return { perUser, total: perUser * users, annualSavings: monthly * users * 2 };
}

export function enquiry(plan: Plan, users: number, billing: Billing) {
  const price = estimate(plan, users, billing);
  const team = users + (users === 1 ? ' user' : ' users');
  const period = billing === 'annual' ? 'year' : 'month';
  return plan + ' · ' + team + ' · ' + (billing === 'annual' ? 'Annual' : 'Monthly') +
    (price ? ' · ' + inr(price.total) + ' per ' + period + ' before tax' : ' · Custom quote');
}
