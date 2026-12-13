import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Logger } from 'pino';
import { logger as defaultLogger } from '../utils/logger';
import { getRequestId } from '../utils/request-context';

const MAX_PATH_LENGTH = 200;
const SKIPPED_PATHS = new Set(['/health']);

export function createAccessLogMiddleware(log: Logger = defaultLogger): RequestHandler {
  return function accessLog(req: Request, res: Response, next: NextFunction): void {
    const startedAt = process.hrtime.bigint();
    // Read now (inside the request context); the 'finish' callback may run outside it.
    const requestId = getRequestId();

    res.on('finish', () => {
      // Path only: query strings can carry phone numbers or other personal data.
      const path = req.originalUrl.split('?')[0] ?? '';
      if (req.method === 'OPTIONS' || SKIPPED_PATHS.has(path)) {
        return;
      }

      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      const fields = {
        event: 'http_request',
        requestId,
        method: req.method,
        path: path.slice(0, MAX_PATH_LENGTH),
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        userId: req.auth?.userId,
        companyId: req.auth?.companyId,
      };

      if (res.statusCode >= 500) {
        log.error(fields);
      } else if (res.statusCode >= 400) {
        log.warn(fields);
      } else {
        log.info(fields);
      }
    });

    next();
  };
}