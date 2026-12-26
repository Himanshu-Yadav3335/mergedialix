import { Router } from 'express';
import { listLeadStatusesQuerySchema, savePipelineSchema } from '@mergedialix/shared';
import { createLeadStatusesController } from '../controllers/lead-statuses.controller';
import { requireRole } from '../middleware/require-role.middleware';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import {
  defaultLeadStatusesService,
  LeadStatusesService,
} from '../services/lead-statuses.service';

/** Mounted at /lead-statuses after authenticate + tenantMiddleware (see createApp). */
export function createLeadStatusesRouter(
  service: LeadStatusesService = defaultLeadStatusesService,
): Router {
  const router = Router();
  const controller = createLeadStatusesController(service);

  router.get('/', validateQuery(listLeadStatusesQuerySchema), controller.list);

  router.put('/', requireRole('admin'), validateQuery(listLeadStatusesQuerySchema),
    validateBody(savePipelineSchema), controller.save);

  return router;
}
