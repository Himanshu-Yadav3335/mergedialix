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
    list: asyncHandler(async (_req: Request, res: Response) => {
      res.status(200).json(await service.list());
    }),
  };
}
