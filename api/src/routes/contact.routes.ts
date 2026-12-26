import { createHash } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { contactSchema } from '@mergedialix/shared';
import { z } from 'zod';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import { submitContact } from '../controllers/contact.controller';

const limits = {
  windowMs: 15 * 60_000,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'RATE_LIMIT_EXCEEDED', message: 'Too many enquiries. Please try again in 15 minutes.', details: null,
  },
};

export function createContactRouter() {
  const router = Router();
  router.post('/',
    rateLimit({ ...limits, limit: 10 }),
    validateQuery(z.strictObject({})),
    validateBody(contactSchema),
    rateLimit({
      ...limits, limit: 3,
      keyGenerator: req => createHash('sha256').update(req.body.email).digest('hex'),
    }),
    submitContact,
  );
  return router;
}
