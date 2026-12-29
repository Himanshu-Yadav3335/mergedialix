import { Router } from 'express';
import { z } from 'zod';
import { workspaceProfileSchema } from '@mergedialix/shared';
import { requireRole } from '../middleware/require-role.middleware';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import { asyncHandler } from '../utils/async-handler';
import { setupStatus, renameWorkspace } from '../services/workspace-setup.service';

export function createWorkspaceSetupRouter() {
  const router = Router();
  router.use(requireRole('admin'), validateQuery(z.strictObject({})));
  router.get('/', asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await setupStatus(req.auth!));
  }));
  router.patch('/', validateBody(workspaceProfileSchema), asyncHandler(async (req, res) => {
    await renameWorkspace(req.auth!.companyId, req.body.companyName);
    res.sendStatus(204);
  }));
  return router;
}
