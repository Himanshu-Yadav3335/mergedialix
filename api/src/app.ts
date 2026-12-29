import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { env } from './config/env';
import { createAccessLogMiddleware } from './middleware/access-log.middleware';
import { authenticate } from './middleware/auth.middleware';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';
import { tenantMiddleware } from './middleware/tenant.middleware';
import { createContactRouter } from './routes/contact.routes';
import { publicCareers, recruitment } from './routes/careers.routes';
import { createAuthRouter } from './routes/auth.routes';
import { createUsersRouter } from './routes/users.routes';
import { AuthService, defaultAuthService } from './services/auth.service';
import { createLeadsRouter } from './routes/leads.routes';
import { createLeadNotesRouter } from './routes/lead-notes.routes';
import { createTasksRouter } from './routes/tasks.routes';
import { createReportsRouter } from './routes/reports.routes';
import { createAttendanceRouter } from './routes/attendance.routes';
import { billingWebhook, createBillingRouter, requireGrowth } from './routes/billing.routes';
import { createWorkspaceSetupRouter } from './routes/workspace-setup.routes';
import { createLeadStatusesRouter } from './routes/lead-statuses.routes';
import { createCallsRouter, createExcludedNumbersRouter } from './routes/calls.routes';



export interface CreateAppOptions {
  authService?: AuthService;
  /**
   * Mounted BEFORE the auth guard. Intended for tests that need a route without
   * authenticate/tenant middleware. Never use this for real feature routes.
   */
  mountUnguardedRoutes?: (apiV1: Router) => void;
  /** Mounted AFTER the guard: every route here already has authenticate + tenant context. */
  mountExtraRoutes?: (apiV1: Router) => void;
  trustProxyHops?: number;
  /** Logger for the access log. Defaults to the shared application logger. */
  logger?: Logger;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  const trustProxyHops = options.trustProxyHops ?? env.TRUST_PROXY_HOPS;
  if (trustProxyHops > 0) {
    app.set('trust proxy', trustProxyHops);
  }

  // First, so every later middleware, route and log line runs inside the request context.
  app.use(requestIdMiddleware);
  app.use(createAccessLogMiddleware(options.logger));

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
      exposedHeaders: ['X-Request-Id'],
    }),
  );
  // Only the application endpoint accepts a larger JSON body for its PDF.
  app.use('/api/v1/careers', publicCareers());
  app.post('/api/v1/billing/webhook', express.raw({ type: 'application/json', limit: '100kb' }), billingWebhook);
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  const apiV1 = express.Router();

  // Public routes do not read or write company data.
  apiV1.use('/contact', createContactRouter());
  apiV1.use('/auth', createAuthRouter(options.authService ?? defaultAuthService));

  if (options.mountUnguardedRoutes) {
    options.mountUnguardedRoutes(apiV1);
  }

  // Secure by default: everything mounted below this line requires a valid JWT
  // and runs inside the tenant context taken from that JWT.
  apiV1.use(authenticate, tenantMiddleware);
  apiV1.use('/billing', createBillingRouter());
  apiV1.use(['/attendance', '/reports/analytics', '/reports/team-activity', '/reports/export', '/reports/alerts'], requireGrowth);
  apiV1.use('/recruitment', recruitment());

  apiV1.use('/users/me/excluded-numbers', createExcludedNumbersRouter());
  apiV1.use('/users', createUsersRouter());
  apiV1.use('/calls', createCallsRouter());
  apiV1.use('/leads', createLeadsRouter());
  apiV1.use('/leads/:id/notes', createLeadNotesRouter());
  apiV1.use('/tasks', createTasksRouter());
  apiV1.use('/reports', createReportsRouter());
  apiV1.use('/attendance', createAttendanceRouter());
  apiV1.use('/workspace-setup', createWorkspaceSetupRouter());
  apiV1.use('/lead-statuses', createLeadStatusesRouter());

  if (options.mountExtraRoutes) {
    options.mountExtraRoutes(apiV1);
  }

  app.use('/api/v1', apiV1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
