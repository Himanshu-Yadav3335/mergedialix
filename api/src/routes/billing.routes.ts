import { Router } from 'express';
import { z } from 'zod';
import { billingActionSchema } from '@mergedialix/shared';
import { ForbiddenError } from '../errors/app-error';
import { requireRole } from '../middleware/require-role.middleware';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import { asyncHandler } from '../utils/async-handler';
import { applyAction, summary, webhook, workspaceAccess } from '../services/billing.service';

export const billingWebhook = asyncHandler(async (req, res) => {
  await webhook(req.body, req.get('X-Razorpay-Signature') ?? '');
  res.sendStatus(204);
});

export const requireGrowth = asyncHandler(async (req, _res, next) => {
  if (!(await workspaceAccess(req.auth!.companyId)).growth) {
    throw new ForbiddenError('GROWTH_REQUIRED', 'This feature requires Growth.');
  }
  next();
});

export function createBillingRouter() {
  const router = Router();
  router.use(validateQuery(z.strictObject({})));
  router.get('/access', asyncHandler(async (req, res) => {
    const access = await workspaceAccess(req.auth!.companyId);
    res.set('Cache-Control', 'private, no-store').json({ ...access, reminder: req.auth!.role === 'admin' ? access.reminder : null });
  }));
  router.use(requireRole('admin'));
  router.get('/', asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await summary(req.auth!.companyId));
  }));
  router.post('/', validateBody(billingActionSchema), asyncHandler(async (req, res) => {
    await applyAction(req.auth!.companyId, req.body);
    res.sendStatus(204);
  }));
  return router;
}
