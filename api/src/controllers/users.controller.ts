import { issueInvitation } from '../services/invitations.service';
import type { Request, Response } from 'express';
import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from '@mergedialix/shared';
import { UnauthorizedError } from '../errors/app-error';
import { defaultUsersService, UsersService } from '../services/users.service';
import type { ScopeAuth } from '../services/role-scope.service';
import { asyncHandler } from '../utils/async-handler';

function requireAuth(req: Request): ScopeAuth {
  if (!req.auth) {
    throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  }
  return req.auth;
}

export function createUsersController(service: UsersService = defaultUsersService) {
  return {
    invite: asyncHandler(async (req: Request, res: Response) => {
      const invitation = await issueInvitation(requireAuth(req), String(req.params.id), req.body.email, req.body.sendEmail);
      res.set('Cache-Control', 'no-store').status(201).json(invitation);
    }),

    list: asyncHandler(async (req: Request, res: Response) => {
      const query = res.locals.query as ListUsersQuery;
      res.status(200).json(await service.list(requireAuth(req), query));
    }),

    create: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as CreateUserInput;
      res.status(201).json(await service.create(requireAuth(req), input));
    }),

    update: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as UpdateUserInput;
      res.status(200).json(await service.update(requireAuth(req), String(req.params.id), input));
    }),

    deactivate: asyncHandler(async (req: Request, res: Response) => {
      res.status(200).json(await service.deactivate(requireAuth(req), String(req.params.id)));
    }),
  };
}