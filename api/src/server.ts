import { createApp } from './app';
import { env } from './config/env';
import { connectDatabase } from './db/connect';
import { logError, logInfo } from './utils/logger';

async function bootstrap(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  const app = createApp();

  app.listen(env.PORT, () => {
    logInfo('api_server_started', { port: env.PORT, nodeEnv: env.NODE_ENV });
  });
}

bootstrap().catch((error: unknown) => {
  logError('api_server_boot_failed', {
    errorName: error instanceof Error ? error.name : 'UnknownError',
  });
  process.exit(1);
});
