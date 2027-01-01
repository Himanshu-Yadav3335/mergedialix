import { afterEach, expect, it, jest } from '@jest/globals';
import { createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { CompanyModel, UserModel } from '../src/models';

const app = createApp();
const path = '/api/v1/billing';
const original = { ...process.env };
afterEach(() => { jest.restoreAllMocks(); process.env = { ...original }; });

async function workspace(name: string, role: 'admin' | 'rep' = 'admin') {
  const companyId = String((await CompanyModel.create({ name }))._id);
  const user = await runWithTenant(companyId, () => UserModel.create({ name, role, phone: '+919800000001' }));
  const token = 'Bearer ' + jwt.sign({ sub: String(user._id), companyId, role, type: 'access' },
    env.JWT_ACCESS_SECRET, { expiresIn: 900 });
  return { companyId,
    get: (url = path) => request(app).get(url).set('Authorization', token),
    post: (body: object) => request(app).post(path).set('Authorization', token).send(body) };
}
const start = { action: 'start', plan: 'Growth', cycle: 'monthly', seats: 1 };
const price = { id: 'plan_G', period: 'monthly', interval: 1, item: { amount: 49900, currency: 'INR' } };
const created = { id: 'sub_A', plan_id: price.id, quantity: 1, status: 'created', paid_count: 0,
  short_url: 'https://rzp.io/example' };
const active = { ...created, status: 'active', paid_count: 1, current_end: Math.floor(Date.now()/1000) + 3600 };
const response = (data: object) => new Response(JSON.stringify(data));
async function setup() {
  const a = await workspace('Alpha');
  Object.assign(process.env, { BILLING_TEST_COMPANY_ID: a.companyId, RAZORPAY_KEY_ID: 'rzp_test_mock',
    RAZORPAY_KEY_SECRET: 'mock', RAZORPAY_WEBHOOK_SECRET: 'hook', RAZORPAY_GROWTH_MONTHLY: price.id,
    RAZORPAY_GROWTH_ANNUAL: 'plan_GA', RAZORPAY_STARTER_MONTHLY: 'plan_S', RAZORPAY_STARTER_ANNUAL: 'plan_SA' });
  const provider = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected request'));
  return { a, provider };
}
function notify(id: string, secret = 'hook') {
  const raw = JSON.stringify({ payload: { subscription: { entity: { id, status: 'active' } } } });
  return request(app).post(path + '/webhook').type('json')
    .set('X-Razorpay-Signature', createHmac('sha256', secret).update(raw).digest('hex')).send(raw);
}

it('reports all bad fields without exposing credentials or making a provider request', async () => {
  const { a, provider } = await setup();
  delete process.env.RAZORPAY_STARTER_MONTHLY;
  Object.assign(process.env, { RAZORPAY_GROWTH_ANNUAL: 'plan_SA', RAZORPAY_GROWTH_MONTHLY: 'https://rzp.io/private',
    RAZORPAY_KEY_ID: 'rzp_live_private', RAZORPAY_KEY_SECRET: 'private-secret', RAZORPAY_WEBHOOK_SECRET: 'private-secret' });
  const result = await a.get().expect(200);
  expect(result.body.enabled).toBe(false);
  expect(result.body.setup).toEqual({ workspace: 'matched', issues: expect.arrayContaining([
    { field: 'RAZORPAY_STARTER_MONTHLY', reason: 'missing' },
    { field: 'RAZORPAY_STARTER_ANNUAL', reason: 'duplicate' },
    { field: 'RAZORPAY_GROWTH_ANNUAL', reason: 'duplicate' },
    { field: 'RAZORPAY_GROWTH_MONTHLY', reason: 'plan' },
    { field: 'RAZORPAY_KEY_ID', reason: 'key' },
    { field: 'RAZORPAY_WEBHOOK_SECRET', reason: 'reused' },
  ]) });
  expect(result.text).not.toMatch(/private|plan_SA|authorization/i);
  await a.post(start).expect(403);
  expect(provider).not.toHaveBeenCalled();
});

it('keeps diagnostics scoped to the selected admin and rechecks corrections', async () => {
  const { a, provider } = await setup();
  const b = await workspace('Beta');
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  const other = await b.get().expect(200);
  expect(other.body.setup).toEqual({ workspace: 'different', issues: [] });
  expect(other.text).not.toContain(a.companyId);
  expect((await a.get(path + '/access')).body).not.toHaveProperty('setup');
  expect((await a.get()).body.setup.issues).toEqual([{ field: 'RAZORPAY_WEBHOOK_SECRET', reason: 'missing' }]);
  process.env.RAZORPAY_WEBHOOK_SECRET = 'unique-hook';
  const ready = await a.get().expect(200);
  expect(ready.body).toMatchObject({ enabled: true, setup: { workspace: 'matched', issues: [] } });
  expect(ready.text).not.toMatch(/unique-hook|rzp_test_|plan_G|Basic /);
  expect(provider).not.toHaveBeenCalled();
});

it('distinguishes a missing workspace from malformed configuration and blocks blank keys', async () => {
  const { a } = await setup();
  delete process.env.BILLING_TEST_COMPANY_ID;
  expect((await a.get()).body.setup.workspace).toBe('unconfigured');
  process.env.BILLING_TEST_COMPANY_ID = 'ObjectId(' + a.companyId + ')';
  expect((await a.get()).body.setup.workspace).toBe('invalid');
  process.env.BILLING_TEST_COMPANY_ID = a.companyId;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_';
  process.env.RAZORPAY_KEY_SECRET = '  ';
  process.env.RAZORPAY_WEBHOOK_SECRET = ' hook ';
  expect((await a.get()).body.setup.issues).toEqual([
    { field: 'RAZORPAY_KEY_ID', reason: 'key' },
    { field: 'RAZORPAY_KEY_SECRET', reason: 'missing' },
    { field: 'RAZORPAY_WEBHOOK_SECRET', reason: 'secret' },
  ]);
  await a.post(start).expect(403);
});

it('isolates access, billing and actions by tenant and role', async () => {
  const { a, provider } = await setup();
  const b = await workspace('Beta');
  const rep = await workspace('Gamma', 'rep');
  await request(app).get(path).expect(401);
  await rep.get().expect(403);
  await rep.post(start).expect(403);
  await b.post(start).expect(403);
  await b.get(path + '/' + a.companyId).expect(404);
  await b.get(path + '/access/' + a.companyId).expect(404);
  await b.post({ ...start, companyId: a.companyId }).expect(400);
  expect((await b.get()).body.subscription).toBeNull();
  expect((await b.get(path + '/access')).body.growth).toBe(true);
  await a.get('/api/v1/reports/analytics').expect(403);
  expect(provider).not.toHaveBeenCalled();
});
it('rejects live keys, invalid quantities and mismatched provider prices', async () => {
  const { a, provider } = await setup();
  await a.post({ ...start, seats: 0 }).expect(400);
  provider.mockResolvedValueOnce(response({ ...price, period: 'yearly' }));
  await a.post(start).expect(502);
  process.env.RAZORPAY_KEY_ID = 'rzp_live_example';
  await a.post(start).expect(403);
  expect(provider).toHaveBeenCalledTimes(1);
});
it('prevents duplicate checkout and reconciles signed events against the stored subscription', async () => {
  const { a, provider } = await setup();
  provider.mockResolvedValueOnce(response(price)).mockResolvedValueOnce(response(created));
  await a.post(start).expect(204);
  await a.post(start).expect(409);
  await notify(created.id, 'wrong').expect(403);
  await notify('sub_B').expect(404);
  expect((await a.get(path + '/access')).body.growth).toBe(false);
  provider.mockResolvedValueOnce(response(active)).mockResolvedValueOnce(response(active));
  await notify(created.id).expect(204);
  await notify(created.id).expect(204);
  expect((await a.get(path + '/access')).body).toMatchObject({ growth: true, reminder: expect.any(String) });
  provider.mockResolvedValueOnce(response({ items: [{ id: 'inv_A', subscription_id: created.id,
    amount: 49900, currency: 'INR', status: 'paid', short_url: 'https://rzp.io/invoice' }] }));
  expect((await a.get()).body.invoices[0].amount).toBe(499);
  provider.mockResolvedValueOnce(response({ ...active, current_end: 1 }));
  await a.post({ action: 'refresh' }).expect(204);
  expect((await a.get(path + '/access')).body.growth).toBe(false);
});
it('requests changes and cancellations at cycle end', async () => {
  const { a, provider } = await setup();
  provider.mockResolvedValueOnce(response(price)).mockResolvedValueOnce(response(active))
    .mockResolvedValueOnce(response(price)).mockResolvedValueOnce(response(active)).mockResolvedValueOnce(response(active));
  await a.post(start).expect(204);
  await a.post({ ...start, action: 'change', seats: 2 }).expect(204);
  expect(provider.mock.calls[3]?.[1]?.body).toContain('cycle_end');
  await a.post({ action: 'cancel' }).expect(204);
  expect(provider.mock.calls[4]?.[1]?.body).toContain('cancel_at_cycle_end');
  await a.post({ action: 'cancel' }).expect(409);
});
it('blocks another checkout after an ambiguous provider timeout', async () => {
  const { a, provider } = await setup();
  provider.mockResolvedValueOnce(response(price));
  await a.post(start).expect(502);
  await a.post(start).expect(409);
});
