import { randomBytes } from 'node:crypto';
import { expect, it } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app';
import { managerEmail, seedManagerDemo } from '../src/services/manager-demo.service';

it('shows synthetic team activity and follow-ups through the manager login without duplicating the tenant', async () => {
  const app = createApp();
  const password = randomBytes(24).toString('hex');
  await seedManagerDemo(password);
  await expect(seedManagerDemo(password)).rejects.toThrow('empty database');
  const login = await request(app).post('/api/v1/auth/login').send({ email: managerEmail, password }).expect(200);
  expect(login.body.user.role).toBe('manager');
  const get = (path: string) => request(app).get('/api/v1/' + path)
    .set('Authorization', 'Bearer ' + login.body.accessToken).expect(200);
  const { body } = await get('reports/dashboard');
  expect(body.pipeline).toHaveLength(5);
  expect(body.activity).toHaveLength(7);
  expect(body.activity.every((row: { made: number }) => row.made > 0)).toBe(true);
  expect(body.nextTasks.length).toBeGreaterThan(0);
  expect(body.overdue).toBeGreaterThanOrEqual(3);
  expect((await get('reports/team-activity')).body.items).toHaveLength(4);
  expect((await get('leads?limit=50')).body.items).toHaveLength(32);
});

it('rejects an empty manager password', async () => {
  await expect(seedManagerDemo('')).rejects.toThrow('password length');
});
