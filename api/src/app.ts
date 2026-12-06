import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { createAuthRouter } from './routes/auth.routes';
import { AuthService, defaultAuthService } from './services/auth.service';

export interface CreateAppOptions {
  authService?: AuthService;
  mountExtraRoutes?: (apiV1: Router) => void;
  trustProxyHops?: number;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  const trustProxyHops = options.trustProxyHops ?? env.TRUST_PROXY_HOPS;
  if (trustProxyHops > 0) {
    app.set('trust proxy', trustProxyHops);
  }

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  const apiV1 = express.Router();
  apiV1.use('/auth', createAuthRouter(options.authService ?? defaultAuthService));

  if (options.mountExtraRoutes) {
    options.mountExtraRoutes(apiV1);
  }

  app.use('/api/v1', apiV1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
