import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/**
 * Load local env files (never committed - see .gitignore). Real environment variables win:
 * process.loadEnvFile does not override keys that are already set. Tests never read them,
 * so a developer's Atlas credentials can't leak into a test run.
 */
function loadEnvFiles(): void {
  if (process.env.NODE_ENV === 'test') return;
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  for (const file of [
    path.join(repoRoot, 'server', '.env'),
    path.join(repoRoot, '.env.local'),
    path.join(repoRoot, '.env'),
  ]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
}
loadEnvFiles();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  /** Empty → use the embedded MongoDB (see db/connect.ts). */
  MONGODB_URI: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  /** Database name used with MONGODB_URI (Atlas URIs often have no path). */
  MONGODB_DB: z.string().trim().min(1).default('screen-builder'),
  JWT_SECRET: z.string().min(32).default('dev-only-secret-change-me-0123456789abcdef'),
  SESSION_TTL_HOURS: z.coerce.number().positive().max(24 * 30).default(8),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
});

export type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    // Fail fast at boot with a readable message instead of a confusing runtime error later.
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${issues}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && env.JWT_SECRET.startsWith('dev-only-')) {
    throw new Error('JWT_SECRET must be set in production');
  }
  return env;
}

export const env = loadEnv();
export const isProduction = env.NODE_ENV === 'production';
