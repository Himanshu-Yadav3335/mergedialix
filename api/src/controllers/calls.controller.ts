import type { Request, Response } from 'express';
import type {
  ListCallsQuery,
  SetExcludedNumbersInput,
  SyncCallsInput,
  UpdateCallInput,
} from '@mergedialix/shared';
import { UnauthorizedError } from '../errors/app-error';
import { CallsService, defaultCallsService } from '../services/calls.service';
import type { ScopeAuth } from '../services/role-scope.service';
import { asyncHandler } from '../utils/async-handler';

function requireAuth(req: Request): ScopeAuth {
  if (!req.auth) {
    throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  }
  return req.auth;
}

export function createCallsController(service: CallsService = defaultCallsService) {
  return {
    sync: asyncHandler(async (req: Request, res: Response) => {
      res.status(200).json(await service.sync(requireAuth(req), req.body as SyncCallsInput));
    }),

    list: asyncHandler(async (req: Request, res: Response) => {
      const query = res.locals.query as ListCallsQuery;
      res.status(200).json(await service.list(requireAuth(req), query));
    }),

    update: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as UpdateCallInput;
      res.status(200).json(await service.update(requireAuth(req), String(req.params.id), input));
    }),

    getExcluded: asyncHandler(async (req: Request, res: Response) => {
      res.status(200).json({ numbers: await service.getExcludedNumbers(requireAuth(req)) });
    }),

    setExcluded: asyncHandler(async (req: Request, res: Response) => {
      const { numbers } = req.body as SetExcludedNumbersInput;
      res.status(200).json({ numbers: await service.setExcludedNumbers(requireAuth(req), numbers) });
    }),
  };
}
