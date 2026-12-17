import type { TeamActivityQuery } from '@mergedialix/shared';
import { UnauthorizedError } from '../errors/app-error';
import { getTeamActivity } from '../services/reports.service';
import { getDashboard } from '../services/dashboard.service';
import { asyncHandler } from '../utils/async-handler';

export const dashboard = asyncHandler(async (req, res) => {
  if (!req.auth) throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  res.json(await getDashboard(req.auth));
});

export const teamActivity = asyncHandler(async (req, res) => {
  if (!req.auth) throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  res.json(await getTeamActivity(req.auth, res.locals.query as TeamActivityQuery));
});
