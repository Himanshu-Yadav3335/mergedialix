import { Router } from 'express';
import { issueInvitationSchema, createUserSchema, listUsersQuerySchema, updateUserSchema } from '@mergedialix/shared';
import { createUsersController } from '../controllers/users.controller';
import { invitationEmailLimiter } from '../middleware/rate-limit.middleware';
import { requireRole } from '../middleware/require-role.middleware';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import { UsersService, defaultUsersService } from '../services/users.service';

/** Mounted after authenticate + tenantMiddleware (see createApp). */
export function createUsersRouter(service: UsersService = defaultUsersService): Router {
  const router = Router();
  const controller = createUsersController(service);

  router.get('/', requireRole('admin', 'manager'), validateQuery(listUsersQuerySchema), controller.list);
  router.post('/', requireRole('admin'), validateBody(createUserSchema), controller.create);
  router.post('/:id/invite', requireRole('admin'), validateBody(issueInvitationSchema), invitationEmailLimiter, controller.invite);
  router.patch('/:id', requireRole('admin'), validateBody(updateUserSchema), controller.update);
  router.post('/:id/deactivate', requireRole('admin'), controller.deactivate);

  return router;
}