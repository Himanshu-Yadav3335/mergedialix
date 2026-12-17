import { Router } from 'express';
import { teamActivityQuerySchema } from '@mergedialix/shared';
import { teamActivity } from '../controllers/reports.controller';
import { requireRole } from '../middleware/require-role.middleware';
import { validateQuery } from '../middleware/validate.middleware';

export function createReportsRouter(): Router {
  const router = Router();
  router.get('/team-activity', requireRole('admin', 'manager'),
    validateQuery(teamActivityQuerySchema), teamActivity);
  return router;
}
