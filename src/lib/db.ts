import 'server-only';

import { existsSync, readFileSync } from 'node:fs';

import pg from 'pg';

import { invalidateQueryCache } from './cache';
import { ConfigError, dbConfig, webDbConfig, type DbConfig } from './env';
import type { AppSwitchesUpdate } from './switches';

/**
 * The dashboard's only door into Aura's database — READ ONLY, with exactly
 * one exception.
 *
 * Every page query runs inside `BEGIN READ ONLY` (`readOnly` below), so
 * Postgres itself refuses any INSERT, UPDATE, DELETE or DDL that could ever
 * slip in there, whatever role the connection string carries. A statement
 * timeout keeps a slow page from holding a pooler slot the backend needs.
 *
 * The exception is `updateAppConfig`: one fixed UPDATE of the four editable
 * `app_config` columns, so app versions can be managed from here. It is a
 * function, not a general "write" helper, on purpose — nothing else in the
 * dashboard can reach a writable transaction.
 *
 * The pool is cached on globalThis so dev-mode hot reloads reuse it instead of
 * leaking a pool (and its connections) per edit.
 */

const STATEMENT_TIMEOUT = '20s';
const OID = { timestamptz: 1184, timestamp: 1114, date: 1082, int8: 20 } as const;

declare global {
  var __auraAdminPool: { pool: pg.Pool; key: string } | undefined;
  var __auraAdminWebPool: { pool: pg.Pool; key: string } | undefined;
  var __auraAdminTables: Set<string> | undefined;
}

/** Timestamps cross into React as ISO strings: serialisable and unambiguous. */
const types = {
  getTypeParser(oid: number, format?: 'text' | 'binary') {
    if (oid === OID.timestamptz) return (value: string) => new Date(value).toISOString();
    // GoTrue stores some columns as `timestamp` (no zone) in UTC.
    if (oid === OID.timestamp) {
      return (value: string) => new Date(`${value.replace(' ', 'T')}Z`).toISOString();
    }
    if (oid === OID.date) return (value: string) => value;
    if (oid === OID.int8) return (value: string) => Number(value);
    return pg.types.getTypeParser(oid, format);
  },
} as pg.CustomTypesConfig;

function isLocal(connectionString: string): boolean {
  try {
    const host = new URL(connectionString).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

/**
 * `sslmode` in the URL would override the `ssl` option below (and node-postgres
 * now reads `require` as verify-full, which rejects Supabase's chain without
 * its CA). TLS is configured explicitly instead, the same way the backend's
 * migrate script does it.
 */
function withoutSslParams(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    for (const key of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'ssl']) {
      url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return connectionString;
  }
}

function sslOptions(config: DbConfig): pg.PoolConfig['ssl'] {
  return sslFor(config.DATABASE_URL, config.DATABASE_SSL_CA);
}

function sslFor(connectionString: string, caPath: string | undefined): pg.PoolConfig['ssl'] {
  if (isLocal(connectionString)) return false;
  if (caPath && existsSync(caPath)) {
    return { rejectUnauthorized: true, ca: readFileSync(caPath, 'utf8') };
  }
  // Encrypted but unverified — the backend's default too. Set DATABASE_SSL_CA
  // to the Supabase CA certificate (Dashboard → Database → SSL) to verify.
  return { rejectUnauthorized: false };
}

function getPool(): { pool: pg.Pool; config: DbConfig } {
  const result = dbConfig();
  if (!result.ok) throw new ConfigError(result.problems);
  const config = result.value;

  const key = `${config.DATABASE_URL}|${config.DATABASE_SSL_CA ?? ''}`;
  if (globalThis.__auraAdminPool?.key === key) {
    return { pool: globalThis.__auraAdminPool.pool, config };
  }
  if (globalThis.__auraAdminPool) {
    // A different database than before (dev only): its cached reads are wrong now.
    void globalThis.__auraAdminPool.pool.end().catch(() => undefined);
    void invalidateQueryCache();
  }
  globalThis.__auraAdminTables = new Set();

  const pool = new pg.Pool({
    connectionString: withoutSslParams(config.DATABASE_URL),
    ssl: sslOptions(config),
    // Small on purpose: this shares Supabase's pooler with the backend.
    max: 4,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'aura-admin',
    types,
  });
  // An idle client erroring (pooler restart) must not crash the server.
  pool.on('error', (err) => console.error('[admin/db] idle client error:', err.message));

  globalThis.__auraAdminPool = { pool, key };
  return { pool, config };
}

export type Query = <T extends pg.QueryResultRow>(
  text: string,
  values?: readonly unknown[],
) => Promise<T[]>;

/**
 * Runs `work` inside one read-only transaction and returns its result. Use
 * one call per page so every number on it comes from the same snapshot.
 */
export async function readOnly<T>(
  work: (query: Query, context: { timeZone: string }) => Promise<T>,
): Promise<T> {
  const { pool, config } = getPool();
  const client = await pool.connect();
  try {
    // REPEATABLE READ: one consistent snapshot, so totals and lists on a page
    // always agree with each other. Multi-statement simple query batches setup
    // into a single round-trip.
    await client.query(
      `begin transaction isolation level repeatable read read only; set local statement_timeout = '${STATEMENT_TIMEOUT}'; set local time zone 'UTC'`,
    );

    const query: Query = async <R extends pg.QueryResultRow>(
      text: string,
      values: readonly unknown[] = [],
    ) => (await client.query<R>(text, values as unknown[])).rows;

    const result = await work(query, { timeZone: config.ADMIN_TIMEZONE });
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * The WEBSITE's database (its own Supabase project), for the website support
 * inbox. Separate pool, same rules: every query in a read-only transaction
 * with a statement timeout, and no write path at all.
 *
 * Returns `null` when WEB_DATABASE_URL is not set, so the page can explain
 * how to connect it instead of failing.
 */
function getWebPool(): pg.Pool | null {
  const result = webDbConfig();
  if (!result.ok) throw new ConfigError(result.problems);
  const url = result.value.WEB_DATABASE_URL;
  if (!url) return null;

  // Both projects are on Supabase, so the main CA file verifies this one too.
  const caPath =
    result.value.WEB_DATABASE_SSL_CA ?? (process.env.DATABASE_SSL_CA?.trim() || undefined);
  const key = `${url}|${caPath ?? ''}`;
  if (globalThis.__auraAdminWebPool?.key === key) return globalThis.__auraAdminWebPool.pool;
  if (globalThis.__auraAdminWebPool) {
    void globalThis.__auraAdminWebPool.pool.end().catch(() => undefined);
    void invalidateQueryCache('web-support');
  }
  for (const k of globalThis.__auraAdminTables ?? []) {
    if (k.startsWith('web:')) globalThis.__auraAdminTables?.delete(k);
  }

  const pool = new pg.Pool({
    connectionString: withoutSslParams(url),
    ssl: sslFor(url, caPath),
    max: 2,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'aura-admin-web',
    types,
  });
  pool.on('error', (err) => console.error('[admin/db] web idle client error:', err.message));

  globalThis.__auraAdminWebPool = { pool, key };
  return pool;
}

/** `readOnly` for the website database. Resolves to `null` when it isn't configured. */
export async function readOnlyWeb<T>(
  work: (query: Query, context: { timeZone: string }) => Promise<T>,
): Promise<T | null> {
  const pool = getWebPool();
  if (!pool) return null;
  const db = dbConfig();
  const timeZone = db.ok ? db.value.ADMIN_TIMEZONE : 'UTC';
  const client = await pool.connect();
  try {
    await client.query(
      `begin transaction isolation level repeatable read read only; set local statement_timeout = '${STATEMENT_TIMEOUT}'; set local time zone 'UTC'`,
    );
    const query: Query = async <R extends pg.QueryResultRow>(
      text: string,
      values: readonly unknown[] = [],
    ) => (await client.query<R>(text, values as unknown[])).rows;
    const result = await work(query, { timeZone });
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Checks whether an optional migration table exists, caching positive hits per
 * database scope so subsequent page loads skip the extra round-trip.
 */
export async function tableExists(
  query: Query,
  regclassName: string,
  scope: 'app' | 'web' = 'app',
): Promise<boolean> {
  const cacheKey = `${scope}:${regclassName}`;
  const cache = (globalThis.__auraAdminTables ??= new Set());
  if (cache.has(cacheKey)) return true;
  const [row] = await query<{ ok: boolean }>(`select to_regclass($1) is not null as ok`, [
    regclassName,
  ]);
  if (row?.ok) {
    cache.add(cacheKey);
    return true;
  }
  return false;
}

export interface AppConfigUpdate {
  platform: 'ios' | 'android';
  minVersion: string;
  latestVersion: string;
  storeUrl: string;
  message: string | null;
  /** `updated_at::text` from when the form was loaded (see AppConfigRow.revision). */
  revision: string;
}

/**
 * The dashboard's ONLY write: one `app_config` row's four editable columns.
 *
 * Applies only if the row still carries `revision` — if someone saved in the
 * meantime, nothing changes and the result is `stale`. The table's own
 * constraints (dotted versions, min ≤ latest, https store link) still guard
 * the values; `updated_at` is set by its trigger.
 *
 * `BEGIN READ WRITE` is explicit because a dedicated read-only role (README)
 * defaults to read-only transactions; that role needs the column grants the
 * app_config migration gives it.
 */
export async function updateAppConfig(input: AppConfigUpdate): Promise<'saved' | 'stale'> {
  const { pool } = getPool();
  const client = await pool.connect();
  try {
    await client.query('begin transaction read write');
    await client.query(`set local statement_timeout = '10s'`);
    const result = await client.query(
      `update public.app_config
          set min_version = $2, latest_version = $3, store_url = $4, message = $5
        where platform = $1 and updated_at = $6::timestamptz`,
      [
        input.platform,
        input.minVersion,
        input.latestVersion,
        input.storeUrl,
        input.message,
        input.revision,
      ],
    );
    await client.query('commit');
    return result.rowCount === 1 ? 'saved' : 'stale';
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Saves the kill switches (#28 item 9): the dashboard's second write, same
 * shape as updateAppConfig. Applies only if the row still carries `revision`,
 * so two admins can't silently overwrite each other; `updated_at` comes from
 * the table's trigger, and another trigger copies every change into
 * `app_switch_log` with `updated_by`.
 */
export async function updateAppSwitches(input: AppSwitchesUpdate): Promise<'saved' | 'stale'> {
  const { pool } = getPool();
  const client = await pool.connect();
  try {
    await client.query('begin transaction read write');
    await client.query(`set local statement_timeout = '10s'`);
    // Own voice only once the backend's migration has added the column, so a
    // save keeps working on a database that doesn't have it yet.
    const { rowCount: hasOwnVoice } = await client.query(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'app_switches'
          and column_name = 'own_voice_enabled'`,
    );
    // Razorpay the same way: only once the 20261221120000 migration added the column.
    const { rowCount: hasRazorpay } = await client.query(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'app_switches'
          and column_name = 'razorpay_ucb'`,
    );
    const extra: unknown[] = [];
    let extraSet = '';
    if (hasOwnVoice) {
      extra.push(input.ownVoiceEnabled);
      extraSet += `, own_voice_enabled = $${8 + extra.length}`;
    }
    if (hasRazorpay) {
      extra.push(input.razorpayUcbEnabled);
      extraSet += `, razorpay_ucb = $${8 + extra.length}`;
    }
    const result = await client.query(
      `update public.app_switches
          set maintenance_enabled = $1, maintenance_message = $2, ambient_music_enabled = $3,
              generation_paused = $4, generation_paused_message = $5, tts_provider = $6,
              updated_by = $7${extraSet}
        where id = 1 and updated_at = $8::timestamptz`,
      [
        input.maintenanceEnabled,
        input.maintenanceMessage,
        input.ambientMusicEnabled,
        input.generationPaused,
        input.generationPausedMessage,
        input.ttsProvider,
        input.updatedBy,
        input.revision,
        ...extra,
      ],
    );
    await client.query('commit');
    return result.rowCount === 1 ? 'saved' : 'stale';
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
