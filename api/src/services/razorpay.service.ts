import { z } from 'zod';
import { seatPrice, type BillingSetup, type Subscription } from '@mergedialix/shared';
import { AppError } from '../errors/app-error';

export function inspectBilling(companyId: string) {
  const e = process.env;
  const target = e.BILLING_TEST_COMPANY_ID;
  const setup: BillingSetup = {
    workspace: !target?.trim() ? 'unconfigured' : !/^[a-f0-9]{24}$/.test(target) ? 'invalid'
      : target === companyId ? 'matched' : 'different',
    issues: [],
  };
  // Only the selected workspace can inspect the provider settings.
  if (setup.workspace !== 'matched') return { setup, config: null };
  const plans = (['Starter', 'Growth'] as const).flatMap(plan =>
    (['monthly', 'annual'] as const).map(cycle => {
      const field = 'RAZORPAY_' + plan.toUpperCase() + '_' + cycle.toUpperCase();
      return { plan, cycle, field, id: e[field] };
    }));
  const key = e.RAZORPAY_KEY_ID;
  const secret = e.RAZORPAY_KEY_SECRET;
  const webhook = e.RAZORPAY_WEBHOOK_SECRET;
  const { issues } = setup;
  if (!key?.trim()) issues.push({ field: 'RAZORPAY_KEY_ID', reason: 'missing' });
  else if (!/^rzp_test_[a-zA-Z0-9]+$/.test(key)) issues.push({ field: 'RAZORPAY_KEY_ID', reason: 'key' });
  for (const field of ['RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) {
    const value = e[field];
    if (!value?.trim()) issues.push({ field, reason: 'missing' });
    else if (value !== value.trim() || /^['"]|['"]$/.test(value)) issues.push({ field, reason: 'secret' });
  }
  if (secret?.trim() && secret === webhook) issues.push({ field: 'RAZORPAY_WEBHOOK_SECRET', reason: 'reused' });
  for (const { field, id } of plans) {
    if (!id?.trim()) issues.push({ field, reason: 'missing' });
    else if (!/^plan_[a-zA-Z0-9]+$/.test(id)) issues.push({ field, reason: 'plan' });
    else if (plans.some(p => p.field !== field && p.id === id)) issues.push({ field, reason: 'duplicate' });
  }
  if (issues.length || !key || !secret || !webhook) return { setup, config: null };
  return { setup, config: { plans, webhook, authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64') } };
}

export function testConfig(companyId: string) {
  return inspectBilling(companyId).config;
}
export type Config = NonNullable<ReturnType<typeof testConfig>>;

function unavailable() {
  return new AppError(502, 'BILLING_PROVIDER', 'Unable to confirm with Razorpay. Refresh before trying again.');
}
async function call<T>(config: Config, path: string, schema: z.ZodType<T>, method = 'GET', body?: object) {
  try {
    const response = await fetch('https://api.razorpay.com/v1/' + path, {
      method, headers: { Authorization: config.authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (response.status === 400) throw new AppError(422, 'BILLING_REJECTED',
      'Razorpay declined this request. Check the plan and payment method.');
    if (!response.ok) throw unavailable();
    return schema.parse(await response.json());
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw unavailable();
  }
}

export async function checkPrice(config: Config, plan: Subscription['plan'], cycle: Subscription['cycle']) {
  const id = config.plans.find(p => p.plan === plan && p.cycle === cycle)!.id!;
  await call(config, 'plans/' + id, z.object({
    id: z.literal(id), period: z.literal(cycle === 'annual' ? 'yearly' : 'monthly'), interval: z.literal(1),
    item: z.object({ amount: z.literal(seatPrice(plan, cycle) * 100), currency: z.literal('INR') }),
  }));
  return id;
}

const link = z.string().nullish().transform(value => {
  if (!value) return null;
  const url = new URL(value);
  return url.protocol === 'https:' && /(^|\.)(razorpay\.com|rzp\.io|rzp\.me)$/.test(url.hostname) ? url.href : null;
});
const entity = z.object({
  id: z.string().regex(/^sub_[a-zA-Z0-9]+$/), plan_id: z.string(), quantity: z.number().int().positive(),
  status: z.enum(['created','authenticated','active','pending','halted','paused','cancelled','completed','expired']),
  paid_count: z.number().int().nonnegative(), current_end: z.number().int().nullish(),
  short_url: link, has_scheduled_changes: z.boolean().optional(),
});

export async function subscription(config: Config, previous?: Subscription, method = 'GET', body?: object,
  cancel = false): Promise<Subscription> {
  const path = 'subscriptions' + (previous ? '/' + previous.id : '') + (cancel ? '/cancel' : '');
  const data = await call(config, path, entity, method, body);
  const choice = config.plans.find(p => p.id === data.plan_id);
  if (!choice || (previous && data.id !== previous.id)) throw unavailable();
  return {
    id: data.id, plan: choice.plan, cycle: choice.cycle, seats: data.quantity,
    status: data.status, paid: data.paid_count > 0, end: data.current_end ? data.current_end * 1000 : null,
    checkout: data.status === 'created' ? data.short_url : null,
    scheduled: !!data.has_scheduled_changes, stopping: cancel || !!previous?.stopping,
  };
}

export async function invoices(config: Config, id: string) {
  const result = await call(config, 'invoices?subscription_id=' + id + '&count=10', z.object({
    items: z.array(z.object({ id: z.string(), subscription_id: z.literal(id), amount: z.number().int(),
      currency: z.literal('INR'), status: z.string(), short_url: link })).max(10),
  }));
  return result.items.map(i => ({ id: i.id, amount: i.amount / 100, status: i.status, url: i.short_url }));
}
