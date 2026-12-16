import type { Request, Response } from 'express';
import type { CreateLeadNoteInput, ListLeadNotesQuery } from '@mergedialix/shared';
import { UnauthorizedError } from '../errors/app-error';
import { defaultLeadNotesService, LeadNotesService } from '../services/lead-notes.service';
import type { ScopeAuth } from '../services/role-scope.service';
import { asyncHandler } from '../utils/async-handler';

function requireAuth(req: Request): ScopeAuth {
  if (!req.auth) {
    throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  }
  return req.auth;
}

export function createLeadNotesController(
  service: LeadNotesService = defaultLeadNotesService,
) {
  return {
    list: asyncHandler(async (req: Request, res: Response) => {
      const query = res.locals.query as ListLeadNotesQuery;
      res.status(200).json(await service.list(requireAuth(req), String(req.params.id), query));
    }),

    create: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as CreateLeadNoteInput;
      res.status(201).json(await service.create(requireAuth(req), String(req.params.id), input));
    }),
  };
}
