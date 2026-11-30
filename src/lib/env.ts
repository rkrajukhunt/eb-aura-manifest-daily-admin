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

/**
 * Clerk (https://clerk.com) signs admins in. Only people you invite in the
 * Clerk dashboard can sign in: set Configure → Restrictions → Sign-up mode to
 * "Restricted", and give each admin `{"role": "admin"}` as public metadata.
 * The publishable key is public (it is sent to the browser); the secret key
 * never leaves this server.
 */
const clerkSchema = z.object({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.preprocess(
    blankAsUnset,
    z
      .string({ required_error: 'is required' })
      .regex(/^pk_(test|live)_/, 'must be a Clerk publishable key (pk_test_… or pk_live_…)'),
  ),
  CLERK_SECRET_KEY: z.preprocess(
    blankAsUnset,
    z
      .string({ required_error: 'is required' })
      .regex(/^sk_(test|live)_/, 'must be a Clerk secret key (sk_test_… or sk_live_…)'),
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

/**
 * The website's own Supabase project (eb-aura-manifest-daily-web), where its
 * /support form saves `support_messages`. Optional: without it the Support
 * page's Website tab explains how to connect it.
 */
const webDbSchema = z.object({
  WEB_DATABASE_URL: z.preprocess(
    blankAsUnset,
    z
      .string()
      .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// connection string')
      .optional(),
  ),
  WEB_DATABASE_SSL_CA: z.preprocess(blankAsUnset, z.string().optional()),
});

/**
 * The backend's admin API (#62), used by the Test users page to delete test
 * accounts. The dashboard itself stays read-only: deletion happens in the
 * backend, which holds the service role. Both optional — without them the
 * page explains how to connect it. The secret is sent from this server only,
 * never to a browser.
 */
const adminApiSchema = z
  .object({
    ADMIN_API_URL: z.preprocess(
      blankAsUnset,
      z
        .string()
        .url('must be the backend URL, e.g. https://api.example.com')
        .refine(
          (value) =>
            /^https:\/\//.test(value) || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(value),
          'must be https (http only for localhost)',
        )
        .optional(),
    ),
    ADMIN_API_SECRET: z.preprocess(
      blankAsUnset,
      z.string().min(32, 'must be at least 32 characters').optional(),
    ),
  })
  .refine((env) => Boolean(env.ADMIN_API_URL) === Boolean(env.ADMIN_API_SECRET), {
    message: 'and ADMIN_API_SECRET must be set together',
    path: ['ADMIN_API_URL'],
  });

export type AdminApiConfig = z.infer<typeof adminApiSchema>;
export type ClerkConfig = z.infer<typeof clerkSchema>;
export type WebDbConfig = z.infer<typeof webDbSchema>;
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

export function parseClerkConfig(env: Env): ConfigResult<ClerkConfig> {
  return parse(clerkSchema, env);
}

export function parseDbConfig(env: Env): ConfigResult<DbConfig> {
  return parse(dbSchema, env);
}

export function parseWebDbConfig(env: Env): ConfigResult<WebDbConfig> {
  return parse(webDbSchema, env);
}

export function parseAdminApiConfig(env: Env): ConfigResult<AdminApiConfig> {
  return parse(adminApiSchema, env);
}

export function adminApiConfig(): ConfigResult<AdminApiConfig> {
  return parseAdminApiConfig(process.env);
}

export function webDbConfig(): ConfigResult<WebDbConfig> {
  return parseWebDbConfig(process.env);
}

export function clerkConfig(): ConfigResult<ClerkConfig> {
  return parseClerkConfig(process.env);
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
