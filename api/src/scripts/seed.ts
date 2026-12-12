import { env } from '../config/env';
import { connectDatabase, disconnectDatabase } from '../db/connect';
import { AppError } from '../errors/app-error';
import { parseSeedInput, seedFirstCompany } from '../services/seed.service';
import { logError, logInfo, maskPhone } from '../utils/logger';

/**
 * Raw error messages can contain phone numbers or emails (for example duplicate-key errors),
 * so only the error name and Mongo code are logged.
 */
function describeUnknownError(error: unknown): Record<string, string | number> {
  const meta: Record<string, string | number> = {
    errorName: error instanceof Error ? error.name : 'UnknownError',
  };
  if (typeof error === 'object' && error !== null) {
    const { code, codeName } = error as { code?: unknown; codeName?: unknown };
    if (typeof code === 'number') meta.errorCode = code;
    if (typeof codeName === 'string') meta.errorCodeName = codeName;
  }
  return meta;
}

async function main(): Promise<void> {
  // Validate first, so bad input fails before any database connection is opened.
  const input = parseSeedInput(process.env);

  await connectDatabase(env.MONGODB_URI);
  try {
    const result = await seedFirstCompany(input);
    logInfo('seed_completed', {
      companyId: result.companyId,
      adminId: result.adminId,
      leadStatusCount: result.leadStatusCount,
      adminPhoneMasked: maskPhone(input.adminPhone),
    });
  } finally {
    await disconnectDatabase();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    if (error instanceof AppError) {
      logError('seed_failed', {
        code: error.code,
        message: error.message,
        details: JSON.stringify(error.details),
      });
    } else {
      logError('seed_failed', describeUnknownError(error));
    }
    process.exit(1);
  });