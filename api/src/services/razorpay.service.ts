import { z } from 'zod';
import { seatPrice, type Subscription } from '@mergedialix/shared';
import { AppError } from '../errors/app-error';

export function testConfig(companyId: string) {
  const e = process.env;
  if (!companyId || companyId !== e.BILLING_TEST_COMPANY_ID) return null;
  const plans = (['Starter', 'Growth'] as const).flatMap(plan =>
    (['monthly', 'annual'] as const).map(cycle => ({
      plan, cycle, id: e['RAZORPAY_' + plan.toUpperCase() + '_' + cycle.toUpperCase()],
    })));
  const key = e.RAZORPAY_KEY_ID;
  const secret = e.RAZORPAY_KEY_SECRET;
  const webhook = e.RAZORPAY_WEBHOOK_SECRET;
  if (!key?.startsWith('rzp_test_') || !secret || !webhook || secret === webhook ||
      plans.some(p => !/^plan_[a-zA-Z0-9]+$/.test(p.id ?? '')) ||
      new Set(plans.map(p => p.id)).size !== plans.length) return null;
  return { plans, webhook, authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64') };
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
