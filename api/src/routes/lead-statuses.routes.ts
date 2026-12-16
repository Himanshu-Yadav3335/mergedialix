import { Router } from 'express';
import { listLeadStatusesQuerySchema } from '@mergedialix/shared';
import { createLeadStatusesController } from '../controllers/lead-statuses.controller';
import { validateQuery } from '../middleware/validate.middleware';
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

  return router;
}
