import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';

const url = '/api/v1/contact';
const form = {
  name: ' Example Person ', email: 'Visitor@Example.com', phone: '9876543210',
  company: 'Example Co', topic: 'Product support', message: 'Please help with a follow-up.',
};
const mockMail = () => jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id: 'queued' }));

describe('public website enquiries', () => {
  let app: ReturnType<typeof createApp>;
  let mail: ReturnType<typeof mockMail>;
  beforeEach(() => {
    jest.replaceProperty(env, 'contactTo', 'team@example.com');
    jest.replaceProperty(env, 'invitationEmail', { apiKey: 'fake', from: 'sender@example.com', origin: '' });
    mail = mockMail();
    app = createApp();
  });
  afterEach(() => { jest.restoreAllMocks(); });

  it('queues a plain text message for the configured inbox and a fixed receipt for the visitor', async () => {
    const response = await request(app).post(url).send(form).expect(202);
    expect(response.body).toEqual({ accepted: true, acknowledgementQueued: true });
    expect(mail).toHaveBeenCalledTimes(2);
    const sent = mail.mock.calls.map(([, options]) => JSON.parse(String(options?.body)));
    expect(sent[0]).toMatchObject({ to: ['team@example.com'], reply_to: 'visitor@example.com',
      from: 'Mergedialix <sender@example.com>', subject: 'Mergedialix enquiry · Product support' });
    expect(sent[0].text).toContain('+919876543210');
    expect(sent[0].text).toContain(form.message);
    expect(sent[1].to).toEqual(['visitor@example.com']);
    expect(sent[1].text).not.toContain(form.message);
    expect(sent[1].text).not.toContain(form.company);
    expect(response.text).not.toContain('team@example.com');
  });

  it('rejects company, recipient and scope overrides without accessing any tenant data', async () => {
    for (const extra of [{ companyId: 'a'.repeat(24) }, { to: 'other@example.com' }, { role: 'admin' },
      { email: 'bad' }, { topic: 'invalid' }, { name: 'a\nb' }, { phone: 'bad' }, { message: 'x'.repeat(3001) }]) {
      await request(app).post(url).send({ ...form, ...extra }).expect(400);
    }
    await request(app).post(url + '?companyId=foreign').send(form).expect(400);
    expect(mail).not.toHaveBeenCalled();
  });

  it('drops submissions with a populated bot field', async () => {
    await request(app).post(url).send({ ...form, website: 'example.com' }).expect(202);
    expect(mail).not.toHaveBeenCalled();
  });

  it('fails closed if the destination is missing', async () => {
    jest.replaceProperty(env, 'contactTo', '');
    await request(app).post(url).send(form).expect(503);
    expect(mail).not.toHaveBeenCalled();
  });

  it('sends no receipt after an unconfirmed enquiry and reuses the key on retry', async () => {
    mail.mockRejectedValueOnce(new Error('provider detail'));
    const result = await request(app).post(url).send(form).expect(502);
    expect(result.text).not.toContain('provider detail');
    expect(mail).toHaveBeenCalledTimes(1);
    await request(app).post(url).send(form).expect(202);
    const keys = mail.mock.calls.map(([, init]) => new Headers(init?.headers).get('Idempotency-Key'));
    expect(keys[0]).toBeTruthy();
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('keeps the submission accepted if only the acknowledgement fails', async () => {
    mail.mockResolvedValueOnce(Response.json({ id: 'queued' })).mockResolvedValueOnce(Response.json({}, { status: 429 }));
    await request(app).post(url).send(form).expect(202, { accepted: true, acknowledgementQueued: false });
  });

  it('limits repeat submissions per normalized email', async () => {
    for (let n = 0; n < 3; n++) await request(app).post(url).send(form).expect(202);
    await request(app).post(url).send({ ...form, email: form.email.toLowerCase() }).expect(429);
    expect(mail).toHaveBeenCalledTimes(6);
  });

  it('limits submissions from one IP across addresses', async () => {
    for (let n = 0; n < 10; n++) {
      await request(app).post(url).send({ ...form, email: 'test' + n + '@example.com' }).expect(202);
    }
    await request(app).post(url).send(form).expect(429);
    expect(mail).toHaveBeenCalledTimes(20);
  });
});
