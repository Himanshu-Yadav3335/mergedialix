import { createHash } from 'node:crypto';
import { Router, json } from 'express';
import rateLimit from 'express-rate-limit';
import { APPLICATION_STAGES, applicationSchema, openingSchema } from '@mergedialix/shared';
import { z } from 'zod';
import { env } from '../config/env';
import { runWithTenant } from '../db/tenant-context';
import { AppError } from '../errors/app-error';
import { requireRole } from '../middleware/require-role.middleware';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import * as careers from '../services/careers.service';
import { asyncHandler } from '../utils/async-handler';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const list = validateQuery(z.strictObject({ cursor: id.optional() }));
const empty = validateQuery(z.strictObject({}));
const limits = {
  windowMs: 15 * 60_000, standardHeaders: true, legacyHeaders: false,
  message: { code: 'RATE_LIMIT_EXCEEDED', message: 'Please try again in 15 minutes.', details: null },
};

export function publicCareers() {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/', list, asyncHandler(async (_req, res) => {
    const company = env.careers.company;
    if (!id.safeParse(company).success) {
      res.json({ items: [], next: null });
      return;
    }
    res.json(await runWithTenant(company, () => careers.openings(true, res.locals.query.cursor)));
  }));
  router.post('/:id/apply', rateLimit({ ...limits, limit: 10 }), empty,
    json({ limit: '3mb', inflate: false }), validateBody(applicationSchema),
    rateLimit({ ...limits, limit: 4, keyGenerator: req => createHash('sha256').update(req.body.email).digest('hex') }),
    asyncHandler(async (req, res) => {
      const company = env.careers.company;
      if (!id.safeParse(company).success) throw new AppError(503, 'CAREERS_UNAVAILABLE', 'Applications are unavailable.');
      const jobId = id.parse(req.params.id);
      res.status(201).json(await runWithTenant(company, () => careers.apply(jobId, req.body)));
    }));
  return router;
}

export function recruitment() {
  const router = Router();
  router.use(requireRole('admin'));
  router.get('/access', empty, (req, res) => {
    res.set('Cache-Control', 'no-store').json({ enabled: req.auth?.companyId === env.careers.company });
  });
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.auth?.companyId !== env.careers.company) {
      next(new AppError(403, 'FORBIDDEN', 'Recruitment is unavailable for this workspace.'));
      return;
    }
    next();
  });
  router.get('/jobs', list, asyncHandler(async (_req, res) => {
    res.json(await careers.openings(false, res.locals.query.cursor));
  }));
  router.post('/jobs', empty, validateBody(openingSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await careers.publish(req.body));
  }));
  router.patch('/jobs/:id', empty, validateBody(z.strictObject({ open: z.boolean() })), asyncHandler(async (req, res) => {
    await careers.setOpen(id.parse(req.params.id), req.body.open);
    res.sendStatus(204);
  }));
  router.get('/applications', list, asyncHandler(async (_req, res) => {
    res.json(await careers.candidates(res.locals.query.cursor));
  }));
  router.patch('/applications/:id', empty, validateBody(z.strictObject({ stage: z.enum(APPLICATION_STAGES) })),
    asyncHandler(async (req, res) => {
      await careers.setStage(id.parse(req.params.id), req.body.stage);
      res.sendStatus(204);
    }));
  router.get('/applications/:id/resume', empty, asyncHandler(async (req, res) => {
    res.json(await careers.download(id.parse(req.params.id)));
  }));
  return router;
}
