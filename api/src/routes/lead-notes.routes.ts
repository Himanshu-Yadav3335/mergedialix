import { Router } from 'express';
import { createLeadNoteSchema, listLeadNotesQuerySchema } from '@mergedialix/shared';
import { createLeadNotesController } from '../controllers/lead-notes.controller';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import { LeadNotesService, defaultLeadNotesService } from '../services/lead-notes.service';

/** Mounted at /leads/:id/notes after authenticate + tenantMiddleware (see createApp). */
export function createLeadNotesRouter(
  service: LeadNotesService = defaultLeadNotesService,
): Router {
  const router = Router({ mergeParams: true });
  const controller = createLeadNotesController(service);

  router.get('/', validateQuery(listLeadNotesQuerySchema), controller.list);
  router.post('/', validateBody(createLeadNoteSchema), controller.create);

  return router;
}
