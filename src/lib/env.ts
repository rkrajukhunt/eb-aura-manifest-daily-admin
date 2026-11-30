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

/**
 * Google sign-in for admins (#28 item 10). All optional: without a client id
 * the shared password stays the only way in, exactly as before.
 *
 *   ADMIN_GOOGLE_CLIENT_ID / ADMIN_GOOGLE_CLIENT_SECRET — a Google OAuth
 *     "Web application" client; its redirect URI is
 *     <ADMIN_PUBLIC_URL>/auth/google/callback.
 *   ADMIN_ALLOWED_EMAILS — who may sign in: emails and/or whole domains,
 *     e.g. "mehul@example.com, @emperorbrains.com". Required with Google.
 *   ADMIN_PUBLIC_URL — this dashboard's own address, e.g.
 *     https://admin.example.com (http://localhost:3100 in dev). Required with
 *     Google, so the redirect URI never depends on a request header.
 *   ADMIN_PASSWORD_LOGIN — "on" keeps the shared-password form next to Google.
 *     Default: on without Google, off with it, so turning Google on closes the
 *     shared-password door unless you choose to keep it.
 */
const googleSchema = z
  .object({
    ADMIN_GOOGLE_CLIENT_ID: z.preprocess(blankAsUnset, z.string().min(10).optional()),
    ADMIN_GOOGLE_CLIENT_SECRET: z.preprocess(blankAsUnset, z.string().min(10).optional()),
    ADMIN_ALLOWED_EMAILS: z.preprocess(blankAsUnset, z.string().optional()),
    ADMIN_PUBLIC_URL: z.preprocess(
      blankAsUnset,
      z
        .string()
        .url('must be this dashboard’s address, e.g. https://admin.example.com')
        .refine(
          (value) =>
            /^https:\/\//.test(value) || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(value),
          'must be https (http only for localhost)',
        )
        .optional(),
    ),
    ADMIN_PASSWORD_LOGIN: z.preprocess(blankAsUnset, z.enum(['on', 'off']).optional()),
  })
  .refine(
    (env) => Boolean(env.ADMIN_GOOGLE_CLIENT_ID) === Boolean(env.ADMIN_GOOGLE_CLIENT_SECRET),
    {
      message: 'and ADMIN_GOOGLE_CLIENT_SECRET must be set together',
      path: ['ADMIN_GOOGLE_CLIENT_ID'],
    },
  )
  .refine((env) => !env.ADMIN_GOOGLE_CLIENT_ID || Boolean(env.ADMIN_ALLOWED_EMAILS?.trim()), {
    message: 'is required with Google sign-in (who may sign in)',
    path: ['ADMIN_ALLOWED_EMAILS'],
  })
  .refine((env) => !env.ADMIN_GOOGLE_CLIENT_ID || Boolean(env.ADMIN_PUBLIC_URL), {
    message: 'is required with Google sign-in (for the redirect URI)',
    path: ['ADMIN_PUBLIC_URL'],
  });

export type GoogleEnv = z.infer<typeof googleSchema>;

export interface GoogleSignIn {
  enabled: boolean;
  clientId: string | null;
  clientSecret: string | null;
  allowedEmails: string | null;
  redirectUri: string | null;
  /** Whether the shared-password form is offered. */
  passwordLogin: boolean;
}

export function parseGoogleSignIn(env: Env): ConfigResult<GoogleSignIn> {
  const parsed = parse(googleSchema, env);
  if (!parsed.ok) return parsed;
  const v = parsed.value;
  const enabled = Boolean(v.ADMIN_GOOGLE_CLIENT_ID && v.ADMIN_GOOGLE_CLIENT_SECRET);
  return {
    ok: true,
    value: {
      enabled,
      clientId: v.ADMIN_GOOGLE_CLIENT_ID ?? null,
      clientSecret: v.ADMIN_GOOGLE_CLIENT_SECRET ?? null,
      allowedEmails: v.ADMIN_ALLOWED_EMAILS ?? null,
      redirectUri: v.ADMIN_PUBLIC_URL
        ? `${v.ADMIN_PUBLIC_URL.replace(/\/+$/, '')}/auth/google/callback`
        : null,
      passwordLogin: v.ADMIN_PASSWORD_LOGIN ? v.ADMIN_PASSWORD_LOGIN === 'on' : !enabled,
    },
  };
}

export function googleSignIn(): ConfigResult<GoogleSignIn> {
  return parseGoogleSignIn(process.env);
}

export type AdminApiConfig = z.infer<typeof adminApiSchema>;
export type AuthConfig = z.infer<typeof authSchema>;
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

export function parseAuthConfig(env: Env): ConfigResult<AuthConfig> {
  return parse(authSchema, env);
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
