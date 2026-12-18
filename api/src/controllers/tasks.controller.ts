import type { Request, Response } from 'express';
import type { CalendarQuery, CreateTaskInput, ListTasksQuery, UpdateTaskInput } from '@mergedialix/shared';
import { UnauthorizedError } from '../errors/app-error';
import type { ScopeAuth } from '../services/role-scope.service';
import { defaultTasksService, TasksService } from '../services/tasks.service';
import { asyncHandler } from '../utils/async-handler';

function requireAuth(req: Request): ScopeAuth {
  if (!req.auth) {
    throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  }
  return req.auth;
}

export function createTasksController(service: TasksService = defaultTasksService) {
  return {
    calendar: asyncHandler(async (req: Request, res: Response) => {
      res.json(await service.calendar(requireAuth(req), res.locals.query as CalendarQuery));
    }),

    list: asyncHandler(async (req: Request, res: Response) => {
      const query = res.locals.query as ListTasksQuery;
      res.status(200).json(await service.list(requireAuth(req), query));
    }),

    create: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as CreateTaskInput;
      res.status(201).json(await service.create(requireAuth(req), input));
    }),

    update: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as UpdateTaskInput;
      res.status(200).json(await service.update(requireAuth(req), String(req.params.id), input));
    }),

    complete: asyncHandler(async (req: Request, res: Response) => {
      res.status(200).json(await service.complete(requireAuth(req), String(req.params.id)));
    }),
  };
}
