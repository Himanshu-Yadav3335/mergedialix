import { Router } from 'express';
import {
  assignLeadSchema,
  createLeadSchema,
  importLeadsSchema,
  listLeadsQuerySchema,
  timelineQuerySchema,
  updateLeadSchema,
} from '@mergedialix/shared';
import { createLeadsController } from '../controllers/leads.controller';
import { requireRole } from '../middleware/require-role.middleware';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import { LeadsService, defaultLeadsService } from '../services/leads.service';

/** Mounted after authenticate + tenantMiddleware (see createApp). */
export function createLeadsRouter(service: LeadsService = defaultLeadsService): Router {
  const router = Router();
  const controller = createLeadsController(service);

  router.get('/', validateQuery(listLeadsQuerySchema), controller.list);
  router.post('/', validateBody(createLeadSchema), controller.create);
  router.post('/import', validateBody(importLeadsSchema), controller.importRows);
  router.get('/:id', controller.get);
  router.get('/:id/timeline', validateQuery(timelineQuerySchema), controller.timeline);
  router.patch('/:id', validateBody(updateLeadSchema), controller.update);
  router.delete('/:id', requireRole('manager', 'admin'), controller.remove);
  router.post(
    '/:id/assign',
    requireRole('manager', 'admin'),
    validateBody(assignLeadSchema),
    controller.assign,
  );

  return router;
}
