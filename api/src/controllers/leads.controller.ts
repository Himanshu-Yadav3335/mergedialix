import type { Request, Response } from 'express';
import type {
  AssignLeadInput,
  CreateLeadInput,
  ImportLeadsInput,
  ListLeadsQuery,
  TimelineQuery,
  UpdateLeadInput,
} from '@mergedialix/shared';
import { UnauthorizedError } from '../errors/app-error';
import { listTimeline } from '../services/lead-timeline.service';
import { defaultLeadsService, LeadsService } from '../services/leads.service';
import type { ScopeAuth } from '../services/role-scope.service';
import { asyncHandler } from '../utils/async-handler';

function requireAuth(req: Request): ScopeAuth {
  if (!req.auth) {
    throw new UnauthorizedError('MISSING_TOKEN', 'Authentication required');
  }
  return req.auth;
}

export function createLeadsController(service: LeadsService = defaultLeadsService) {
  return {
    importRows: asyncHandler(async (req: Request, res: Response) => {
      res.json(await service.importRows(requireAuth(req), req.body as ImportLeadsInput));
    }),
    timeline: asyncHandler(async (req: Request, res: Response) => {
      const auth = requireAuth(req);
      const lead = await service.get(auth, String(req.params.id));
      res.json(await listTimeline(auth, lead.id, res.locals.query as TimelineQuery));
    }),

    list: asyncHandler(async (req: Request, res: Response) => {
      const query = res.locals.query as ListLeadsQuery;
      res.status(200).json(await service.list(requireAuth(req), query));
    }),

    get: asyncHandler(async (req: Request, res: Response) => {
      res.status(200).json(await service.get(requireAuth(req), String(req.params.id)));
    }),

    create: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as CreateLeadInput;
      res.status(201).json(await service.create(requireAuth(req), input));
    }),

    update: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as UpdateLeadInput;
      res.status(200).json(await service.update(requireAuth(req), String(req.params.id), input));
    }),

    remove: asyncHandler(async (req: Request, res: Response) => {
      await service.remove(requireAuth(req), String(req.params.id));
      res.status(204).send();
    }),

    assign: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as AssignLeadInput;
      res.status(200).json(await service.assign(requireAuth(req), String(req.params.id), input));
    }),
  };
}
