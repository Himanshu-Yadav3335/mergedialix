import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Types } from 'mongoose';
import type { UserRole } from '@mergedialix/shared';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant } from '../src/db/tenant-context';
import { UserModel } from '../src/models/user.model';
import { OpeningModel, ApplicationModel } from '../src/models/careers.model';
import { resumes } from '../src/services/resume.service';

const company = String(new Types.ObjectId());
const other = String(new Types.ObjectId());
const base = '/api/v1/recruitment';
const jobs = base + '/jobs';
const applications = base + '/applications';
const board = '/api/v1/careers';
const job = { title: 'Engineer', kind: 'Internship', location: 'Remote', description: 'Build mobile tools.' } as const;
const form = { name: 'Asha', email: 'Person@Example.com', consent: true,
  resume: Buffer.from('%PDF-1.7\nexample\n%%EOF').toString('base64') };

async function login(companyId: string, role: UserRole, phone: string) {
  const user = await runWithTenant(companyId, () => UserModel.create({ name: 'Example', phone, role, isActive: true }));
  return 'Bearer ' + jwt.sign({ sub: String(user._id), companyId, role, type: 'access' }, env.JWT_ACCESS_SECRET);
}

describe('Mergedialix careers', () => {
  let app: ReturnType<typeof createApp>;
  let auth: string;
  beforeEach(async () => {
    jest.replaceProperty(env, 'careers', { company, bucket: 'private', region: 'auto', endpoint: 'https://example.com',
      accessKeyId: 'example', secretAccessKey: 'example' });
    jest.replaceProperty(env, 'invitationEmail', { apiKey: 'fake', from: 'team@example.com', origin: '' });
    jest.spyOn(resumes, 'save').mockResolvedValue(undefined);
    jest.spyOn(resumes, 'remove').mockResolvedValue(undefined);
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id: 'queued' }));
    auth = await login(company, 'admin', '+919800006501');
    app = createApp();
  });
  afterEach(() => { jest.restoreAllMocks(); });
  async function publish() {
    const result = await request(app).post(jobs).set('Authorization', auth).send(job).expect(201);
    return String(result.body.id);
  }
  async function submit() {
    const id = await publish();
    await request(app).post(board + '/' + id + '/apply').send(form).expect(201);
    const result = await request(app).get(applications).set('Authorization', auth).expect(200);
    return result.body.items[0];
  }
  it('publishes and closes an opening and rejects applications after closure', async () => {
    const id = await publish();
    const result = await request(app).get(board).expect(200);
    expect(result.body.items).toEqual([{ ...job, id, open: true }]);
    await request(app).patch(jobs + '/' + id).set('Authorization', auth).send({ open: false }).expect(204);
    expect((await request(app).get(board)).body.items).toEqual([]);
    await request(app).post(board + '/' + id + '/apply').send(form).expect(404);
    expect(resumes.save).not.toHaveBeenCalled();
  });
  it('stores a private PDF, sends a receipt, updates stage and signs an expiring download', async () => {
    const candidate = await submit();
    expect(candidate).toMatchObject({ name: form.name, stage: 'New', email: 'person@example.com' });
    expect(candidate).not.toHaveProperty('resumeKey');
    expect(candidate).not.toHaveProperty('companyId');
    expect(resumes.save).toHaveBeenCalledWith(expect.stringContaining('careers/' + company), expect.any(Buffer));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('https://api.resend.com/emails', expect.objectContaining({
      body: expect.stringContaining('"to":["person@example.com"]'),
    }));
    const path = applications + '/' + candidate.id;
    await request(app).patch(path).set('Authorization', auth).send({ stage: 'Interview' }).expect(204);
    const list = await request(app).get(applications).set('Authorization', auth).expect(200);
    expect(list.body.items[0].stage).toBe('Interview');
    const download = await request(app).get(path + '/resume').set('Authorization', auth).expect(200);
    expect(new URL(download.body.url).searchParams.get('X-Amz-Expires')).toBe('60');
    expect(download.headers['cache-control']).toBe('no-store');
  });
  it('denies all management routes to other tenants, managers and reps', async () => {
    const row = await submit();
    await request(app).get(applications).expect(401);
    for (const token of [await login(other, 'admin', '+919800006502'), await login(company, 'manager', '+919800006503'),
      await login(company, 'rep', '+919800006504')]) {
      await request(app).get(jobs).set('Authorization', token).expect(403);
      await request(app).post(jobs).set('Authorization', token).send(job).expect(403);
      await request(app).patch(jobs + '/' + row.jobId).set('Authorization', token).send({ open: false }).expect(403);
      await request(app).get(applications).set('Authorization', token).expect(403);
      await request(app).patch(applications + '/' + row.id).set('Authorization', token).send({ stage: 'Hired' }).expect(403);
      await request(app).get(applications + '/' + row.id + '/resume').set('Authorization', token).expect(403);
    }
  });
  it('limits the recruitment navigation to the configured admin workspace', async () => {
    const path = base + '/access';
    await request(app).get(path).set('Authorization', auth).expect(200, { enabled: true });
    await request(app).get(path).set('Authorization', await login(other, 'admin', '+919800006502'))
      .expect(200, { enabled: false });
  });
  it('returns a temporary error without sending mail if private storage fails', async () => {
    const id = await publish();
    jest.mocked(resumes.save).mockRejectedValueOnce(new Error('offline'));
    await request(app).post(board + '/' + id + '/apply').send(form).expect(503);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('never exposes other tenants through the public board or application IDs', async () => {
    const hidden = await runWithTenant(other, () => OpeningModel.create(job));
    expect((await request(app).get(board)).body.items).toEqual([]);
    await request(app).post(board + '/' + hidden._id + '/apply').send(form).expect(404);
    await request(app).get(board + '?companyId=' + other).expect(400);
    await request(app).patch(jobs + '/' + hidden._id).set('Authorization', auth).send({ open: false }).expect(404);
  });
  it('rejects invalid files, missing consent and injected fields before storage', async () => {
    const url = board + '/' + await publish() + '/apply';
    for (const input of [{ companyId: other }, { consent: false }, { resume: 'dGVzdA==' }, { stage: 'Hired' },
      { resume: Buffer.alloc(2097153).toString('base64') }]) {
      await request(app).post(url).send({ ...form, ...input }).expect(400);
    }
    expect(resumes.save).not.toHaveBeenCalled();
  });
  it('keeps the application if receipt delivery fails and prevents repeat submissions', async () => {
    jest.mocked(fetch).mockRejectedValueOnce(new Error('timeout'));
    const url = board + '/' + await publish() + '/apply';
    const result = await request(app).post(url).send(form).expect(201);
    expect(result.body.confirmationQueued).toBe(false);
    await request(app).post(url).send({ ...form, email: form.email.toLowerCase() }).expect(409);
    expect(resumes.save).toHaveBeenCalledTimes(1);
    expect(await runWithTenant(company, () => ApplicationModel.countDocuments().exec())).toBe(1);
  });
  it('removes an uploaded file when a role closes during upload', async () => {
    const id = await publish();
    jest.mocked(resumes.save).mockImplementationOnce(async () => {
      await OpeningModel.findByIdAndUpdate(id, { open: false });
    });
    await request(app).post(board + '/' + id + '/apply').send(form).expect(404);
    expect(resumes.remove).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('keeps the board empty and management unavailable without a configured tenant', async () => {
    await publish();
    jest.replaceProperty(env, 'careers', { ...env.careers, company: '' });
    await request(app).get(board).expect(200, { items: [], next: null });
    await request(app).get(jobs).set('Authorization', auth).expect(403);
  });
});
