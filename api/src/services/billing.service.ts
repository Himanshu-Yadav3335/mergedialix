import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { terminalStatuses, type BillingAccess, type BillingAction, type BillingSummary, type Subscription } from '@mergedialix/shared';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../errors/app-error';
import { CompanyModel, UserModel } from '../models';
import { testConfig, inspectBilling, checkPrice, subscription, invoices } from './razorpay.service';

async function company(id: string) {
  const doc = await CompanyModel.findById(id).select('plan +testSubscription').lean();
  if (!doc) throw new NotFoundError();
  return doc;
}

export function access(sub?: Subscription): BillingAccess {
  const remaining = (sub?.end ?? 0) - Date.now();
  const paid = sub?.status === 'active' && sub.paid && remaining > 0;
  let reminder = null;
  if (sub && !paid && !['created', 'authenticated'].includes(sub.status)) {
    reminder = 'Subscription inactive. Review billing to restore paid access.';
  } else if (paid && remaining <= 7 * 86400000) {
    reminder = 'Subscription ' + (sub.stopping ? 'ends' : 'cycle ends') + ' on ' +
      new Date(sub.end!).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) + '.';
  }
  return { growth: !!paid && sub?.plan === 'Growth', reminder };
}

export async function workspaceAccess(id: string): Promise<BillingAccess> {
  if (id !== process.env.BILLING_TEST_COMPANY_ID) return { growth: true, reminder: null };
  return access((await company(id)).testSubscription);
}

export async function summary(id: string): Promise<BillingSummary> {
  const { setup, config } = inspectBilling(id);
  const doc = await company(id);
  const sub = id === process.env.BILLING_TEST_COMPANY_ID ? doc.testSubscription : undefined;
  return {
    plan: doc.plan, enabled: !!config, setup, members: await UserModel.countDocuments({ isActive: true }),
    subscription: sub ?? null, ...await workspaceAccess(id),
    invoices: config && sub ? await invoices(config, sub.id).catch(() => null) : [],
  };
}

export async function applyAction(id: string, input: BillingAction, webhookId?: string) {
  const config = testConfig(id);
  if (!config) throw new ForbiddenError('BILLING_DISABLED', 'Test checkout is unavailable.');
  const billingLock = randomUUID();
  const doc = await CompanyModel.findOneAndUpdate(
    { _id: id, billingLock: { $exists: false } }, { $set: { billingLock } },
  ).select('+testSubscription').lean();
  if (!doc) throw new ConflictError('BILLING_BUSY', 'Billing is busy. Refresh shortly.');
  let uncertain = false;
  try {
    const prev = doc.testSubscription;
    if (webhookId && prev?.id !== webhookId) return;
    const active = prev && !terminalStatuses.includes(prev.status);
    let next: Subscription;
    if (input.action === 'refresh') {
      if (!prev) return;
      next = await subscription(config, prev);
    } else {
      if (input.action === 'start' ? active : !prev || prev.status !== 'active' || prev.stopping || prev.scheduled) {
        throw new ConflictError('BILLING_STATE', 'Refresh to check the current subscription.');
      }
      if (input.action === 'cancel') {
        next = await subscription(config, prev, 'POST', { cancel_at_cycle_end: true }, true);
      } else if ('seats' in input) {
        if (input.seats < await UserModel.countDocuments({ isActive: true })) {
          throw new ConflictError('SEATS_REQUIRED', 'Include all active members.');
        }
        const plan_id = await checkPrice(config, input.plan, input.cycle);
        const terms = { plan_id, quantity: input.seats, customer_notify: 1 };
        if (input.action === 'start') {
          // An interrupted POST may still create a mandate. Require reconciliation before another attempt.
          uncertain = true;
          next = await subscription(config, undefined, 'POST', { ...terms,
            total_count: input.cycle === 'annual' ? 5 : 60, expire_by: Math.floor(Date.now()/1000) + 86400,
            notes: { request: billingLock } });
        } else {
          next = await subscription(config, prev, 'PATCH', { ...terms, schedule_change_at: 'cycle_end' });
        }
      } else throw new ConflictError();
    }
    await CompanyModel.updateOne({ _id: id, billingLock }, { $set: { testSubscription: next }, $unset: { billingLock: 1 } });
    uncertain = false;
  } catch (error) {
    if (error instanceof AppError && error.code === 'BILLING_REJECTED') uncertain = false;
    throw error;
  } finally {
    if (!uncertain) await CompanyModel.updateOne({ _id: id, billingLock }, { $unset: { billingLock: 1 } });
  }
}

const event = z.object({ payload: z.object({ subscription: z.object({
  entity: z.object({ id: z.string().regex(/^sub_[a-zA-Z0-9]+$/) }),
}) }) });

export async function webhook(raw: Buffer, signature: string) {
  const id = process.env.BILLING_TEST_COMPANY_ID ?? '';
  const config = testConfig(id);
  if (!config || !Buffer.isBuffer(raw) || !/^[a-f0-9]{64}$/.test(signature) ||
      !timingSafeEqual(createHmac('sha256', config.webhook).update(raw).digest(), Buffer.from(signature, 'hex'))) {
    throw new ForbiddenError();
  }
  let body: unknown;
  try { body = JSON.parse(raw.toString()); } catch { throw new AppError(400, 'INVALID_EVENT', 'Invalid event.'); }
  const parsed = event.safeParse(body);
  if (!parsed.success) throw new AppError(400, 'INVALID_EVENT', 'Invalid subscription event.');
  const subId = parsed.data.payload.subscription.entity.id;
  if (!await CompanyModel.exists({ _id: id, 'testSubscription.id': subId })) throw new NotFoundError();
  await applyAction(id, { action: 'refresh' }, subId);
}
