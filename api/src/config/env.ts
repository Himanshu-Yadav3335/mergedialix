import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  const runtime = globalThis as typeof globalThis & {
    process?: { env?: Record<string, unknown> };
  };
  const parsed = envSchema.safeParse(runtime.process?.env ?? {});
  if (!parsed.success) {
    throw new Error(`Invalid environment variables: ${parsed.error.message}`);
  }
  return parsed.data;
}