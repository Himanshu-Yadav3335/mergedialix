import { UnauthorizedError } from '../errors/app-error';
import type { Request, Response } from 'express';
import {
  defaultLeadStatusesService,
  LeadStatusesService,
} from '../services/lead-statuses.service';
import { asyncHandler } from '../utils/async-handler';

export function createLeadStatusesController(
  service: LeadStatusesService = defaultLeadStatusesService,
) {
  return {
    save: asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) throw new UnauthorizedError();
      res.json(await service.save(req.auth, req.body));
    }),
    list: asyncHandler(async (_req: Request, res: Response) => {
      res.status(200).json(await service.list());
    }),
  };
}
