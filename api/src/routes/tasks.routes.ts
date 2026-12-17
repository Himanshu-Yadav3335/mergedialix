import { Router } from 'express';
import {
  createTaskSchema,
  calendarQuerySchema,
  listTasksQuerySchema,
  updateTaskSchema,
} from '@mergedialix/shared';
import { createTasksController } from '../controllers/tasks.controller';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import { defaultTasksService, TasksService } from '../services/tasks.service';

/** Mounted at /tasks after authenticate + tenantMiddleware (see createApp). */
export function createTasksRouter(service: TasksService = defaultTasksService): Router {
  const router = Router();
  const controller = createTasksController(service);

  router.get('/', validateQuery(listTasksQuerySchema), controller.list);
  router.get('/calendar', validateQuery(calendarQuerySchema), controller.calendar);
  router.post('/', validateBody(createTaskSchema), controller.create);
  router.patch('/:id', validateBody(updateTaskSchema), controller.update);
  router.post('/:id/complete', controller.complete);

  return router;
}
