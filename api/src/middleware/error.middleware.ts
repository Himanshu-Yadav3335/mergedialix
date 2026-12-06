import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError, NotFoundError } from '../errors/app-error';
import { logError } from '../utils/logger';

function isPayloadTooLargeError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const candidate = err as Error & { type?: unknown; status?: unknown; statusCode?: unknown };
  return (
    candidate.type === 'entity.too.large' ||
    candidate.status === 413 ||
    candidate.statusCode === 413
  );
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError('ROUTE_NOT_FOUND', 'The requested endpoint does not exist'));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      code: err.code,
      message: err.message,
      details: err.details ?? null,
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request payload',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    });
    return;
  }

  if (isPayloadTooLargeError(err)) {
    res.status(413).json({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload exceeds the maximum allowed size',
      details: null,
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body',
      details: null,
    });
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Database validation failed',
      details: Object.values(err.errors).map((e) => ({
        path: e.path,
        message: e.message,
      })),
    });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({
      code: 'INVALID_IDENTIFIER',
      message: 'Invalid identifier format',
      details: { path: err.path },
    });
    return;
  }

  logError('unhandled_error', {
    errorName: err instanceof Error ? err.name : 'UnknownError',
  });

  res.status(500).json({
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred',
    details: null,
  });
}
