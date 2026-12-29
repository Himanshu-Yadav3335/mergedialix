import { Router } from 'express';
import { analyticsSchema } from '@mergedialix/shared';
import { salesAnalytics } from '../controllers/reports.controller';
import { alertsQuerySchema, dashboardQuerySchema, reportExportSchema, teamActivityQuerySchema } from '@mergedialix/shared';
import { alerts, dashboard, downloadReport, teamActivity } from '../controllers/reports.controller';
import { requireRole } from '../middleware/require-role.middleware';
import { validateQuery } from '../middleware/validate.middleware';

export function createReportsRouter(): Router {
  const router = Router();
  router.get('/analytics', requireRole('admin', 'manager'), validateQuery(analyticsSchema), salesAnalytics);
  router.get('/alerts', validateQuery(alertsQuerySchema), alerts);
  router.get('/dashboard', validateQuery(dashboardQuerySchema), dashboard);
  router.get('/team-activity', requireRole('admin', 'manager'),
    validateQuery(teamActivityQuerySchema), teamActivity);
  router.get('/export', requireRole('admin', 'manager'),
    validateQuery(reportExportSchema), downloadReport);
  return router;
}
