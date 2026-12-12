import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodError, ZodType } from 'zod';
import { ValidationError } from '../errors/app-error';

export const MAX_VALIDATION_ERROR_DETAILS = 20;

export interface FormattedValidationIssue {
  path: string;
  code: string;
  message: string;
}

export function formatZodIssues(issues: ZodError['issues']): FormattedValidationIssue[] {
  return issues.slice(0, MAX_VALIDATION_ERROR_DETAILS).map((issue) => ({
    path: issue.path.map(String).join('.'),
    code: issue.code,
    message: issue.message,
  }));
}

export function validateBody<TSchema extends ZodType>(schema: TSchema): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(new ValidationError('Invalid request payload', formatZodIssues(result.error.issues)));
      return;
    }
    req.body = result.data;
    next();
  };
}
/**
 * Validates req.query. The parsed (coerced, defaulted) result is stored on
 * res.locals.query; controllers read it from there.
 */
export function validateQuery<TSchema extends ZodType>(schema: TSchema): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(new ValidationError('Invalid query parameters', formatZodIssues(result.error.issues)));
      return;
    }
    res.locals.query = result.data;
    next();
  };
}