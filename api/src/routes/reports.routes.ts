import { Router } from 'express';
import { dashboardQuerySchema, reportExportSchema, teamActivityQuerySchema } from '@mergedialix/shared';
import { dashboard, downloadReport, teamActivity } from '../controllers/reports.controller';
import { requireRole } from '../middleware/require-role.middleware';
import { validateQuery } from '../middleware/validate.middleware';

export function createReportsRouter(): Router {
  const router = Router();
  router.get('/dashboard', validateQuery(dashboardQuerySchema), dashboard);
  router.get('/team-activity', requireRole('admin', 'manager'),
    validateQuery(teamActivityQuerySchema), teamActivity);
  router.get('/export', requireRole('admin', 'manager'),
    validateQuery(reportExportSchema), downloadReport);
  return router;
}
