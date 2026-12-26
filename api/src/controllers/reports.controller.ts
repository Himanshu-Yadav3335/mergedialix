import { getAlerts } from '../services/alerts.service';
import type { AlertsQuery, ReportFilters, TeamActivityQuery } from '@mergedialix/shared';
import { UnauthorizedError } from '../errors/app-error';
import { exportTeamActivity, getTeamActivity } from '../services/reports.service';
import { getDashboard } from '../services/dashboard.service';
import { asyncHandler } from '../utils/async-handler';

export const alerts = asyncHandler(async (req, res) => {
  if (!req.auth) throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  res.set('Cache-Control', 'private, no-store').json(await getAlerts(req.auth, res.locals.query as AlertsQuery));
});

export const downloadReport = asyncHandler(async (req, res) => {
  if (!req.auth) throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  const filters = res.locals.query as ReportFilters;
  const csv = await exportTeamActivity(req.auth, filters);
  res.set('Cache-Control', 'private, no-store')
    .attachment(`team-${filters.from}-${filters.to}.csv`).type('text/csv').send(csv);
});

export const dashboard = asyncHandler(async (req, res) => {
  if (!req.auth) throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  res.json(await getDashboard(req.auth));
});

export const teamActivity = asyncHandler(async (req, res) => {
  if (!req.auth) throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  res.json(await getTeamActivity(req.auth, res.locals.query as TeamActivityQuery));
});
