import { z } from 'zod';

/**
 * Admin configuration, validated lazily — at request time, never at import —
 * so `next build` (and `pnpm build` across the monorepo) succeeds on a machine
 * with no admin env at all. Problems are reported by variable NAME only; a
 * value never reaches a log or a page.
 */

/** An empty string in .env means "unset", exactly as the backend treats it. */
const blankAsUnset = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const authSchema = z.object({
  ADMIN_PASSWORD: z.preprocess(
    blankAsUnset,
    z.string({ required_error: 'is required' }).min(12, 'must be at least 12 characters'),
  ),
  ADMIN_SESSION_SECRET: z.preprocess(
    blankAsUnset,
    z.string({ required_error: 'is required' }).min(32, 'must be at least 32 characters'),
  ),
  ADMIN_SESSION_HOURS: z.preprocess(
    blankAsUnset,
    z.coerce.number().int().min(1).max(168).default(12),
  ),
});

const dbSchema = z.object({
  DATABASE_URL: z.preprocess(
    blankAsUnset,
    z
      .string({ required_error: 'is required' })
      .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// connection string'),
  ),
  DATABASE_SSL_CA: z.preprocess(blankAsUnset, z.string().optional()),
  ADMIN_TIMEZONE: z.preprocess(
    blankAsUnset,
    z.string().default('UTC').refine(isTimeZone, 'must be an IANA time zone, e.g. Asia/Kolkata'),
  ),
});

export type AuthConfig = z.infer<typeof authSchema>;
export type DbConfig = z.infer<typeof dbSchema>;

export type ConfigResult<T> = { ok: true; value: T } | { ok: false; problems: string[] };

type Env = Record<string, string | undefined>;

function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, env: Env): ConfigResult<T> {
  const result = schema.safeParse(env);
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    problems: result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`),
  };
}

export function parseAuthConfig(env: Env): ConfigResult<AuthConfig> {
  return parse(authSchema, env);
}

export function parseDbConfig(env: Env): ConfigResult<DbConfig> {
  return parse(dbSchema, env);
}

export function authConfig(): ConfigResult<AuthConfig> {
  return parseAuthConfig(process.env);
}

export function dbConfig(): ConfigResult<DbConfig> {
  return parseDbConfig(process.env);
}

/** Thrown by data functions when the database env is missing or invalid. */
export class ConfigError extends Error {
  readonly problems: string[];

  // No parameter property: `node --test` strips types and cannot run them.
  constructor(problems: string[]) {
    super(`Admin dashboard is not configured: ${problems.join('; ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}
