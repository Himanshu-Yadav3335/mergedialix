import { describe, it, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { loginSchema } from '@mergedialix/shared';
import { errorHandler } from '../src/middleware/error.middleware';
import {
  MAX_VALIDATION_ERROR_DETAILS,
  validateBody,
} from '../src/middleware/validate.middleware';

describe('Zod 4 Validation & Error Details Cap', () => {
  it('caps validation error details in validateBody for large invalid inputs', async () => {
    const schema = z.strictObject({
      items: z.array(z.number().int()).max(50),
    });

    const app = express();
    app.use(express.json());
    app.post('/test-validate', validateBody(schema), (_req, res) => {
      res.status(200).json({ ok: true });
    });
    app.use(errorHandler);

    const invalidItems = Array.from({ length: 35 }, () => 'not-a-number');
    const res = await request(app).post('/test-validate').send({ items: invalidItems });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.message).toBe('Invalid request payload');
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(res.body.details).toHaveLength(MAX_VALIDATION_ERROR_DETAILS);
    expect(res.body.details[0]).toEqual({
      path: expect.any(String),
      code: expect.any(String),
      message: expect.any(String),
    });
    expect(res.body.stack).toBeUndefined();
  });

  it('caps validation error details when ZodError reaches errorHandler directly', async () => {
    const schema = z.strictObject({
      items: z.array(z.number().int()).max(50),
    });

    const app = express();
    app.use(express.json());
    app.post('/test-direct-zod-error', (req, res, next) => {
      try {
        schema.parse(req.body);
        res.status(200).json({ ok: true });
      } catch (err) {
        next(err);
      }
    });
    app.use(errorHandler);

    const invalidItems = Array.from({ length: 35 }, () => 'bad');
    const res = await request(app).post('/test-direct-zod-error').send({ items: invalidItems });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.message).toBe('Invalid request payload');
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(res.body.details).toHaveLength(MAX_VALIDATION_ERROR_DETAILS);
    expect(res.body.stack).toBeUndefined();
  });

  it('preserves trimming, lowercasing, and strict unknown-key rejection on loginSchema', () => {
    const valid = loginSchema.safeParse({
      email: '  USER@Example.COM  ',
      password: 'Password123!',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe('user@example.com');
    }

    const withCompanyId = loginSchema.safeParse({
      email: 'user@example.com',
      password: 'Password123!',
      companyId: '507f1f77bcf86cd799439011',
    });
    expect(withCompanyId.success).toBe(false);
    if (!withCompanyId.success) {
      expect(withCompanyId.error.issues[0]?.code).toBe('unrecognized_keys');
    }
  });
});
