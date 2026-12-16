import { Router } from 'express';
import {
  listCallsQuerySchema,
  setExcludedNumbersSchema,
  syncCallsSchema,
  updateCallSchema,
} from '@mergedialix/shared';
import { createCallsController } from '../controllers/calls.controller';
import { validateBody, validateQuery } from '../middleware/validate.middleware';

/** Mounted at /calls after authenticate + tenantMiddleware (see createApp). */
export function createCallsRouter(): Router {
  const router = Router();
  const controller = createCallsController();

  router.post('/sync', validateBody(syncCallsSchema), controller.sync);
  router.get('/', validateQuery(listCallsQuerySchema), controller.list);
  router.patch('/:id', validateBody(updateCallSchema), controller.update);

  return router;
}

/** Mounted at /users/me/excluded-numbers: each user manages only their own list. */
export function createExcludedNumbersRouter(): Router {
  const router = Router();
  const controller = createCallsController();

  router.get('/', controller.getExcluded);
  router.put('/', validateBody(setExcludedNumbersSchema), controller.setExcluded);

  return router;
}
