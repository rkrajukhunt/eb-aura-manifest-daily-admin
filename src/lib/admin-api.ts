import 'server-only';

import { adminApiConfig } from './env';
import type {
  CandidateFilter,
  CandidateList,
  ExecuteResult,
  Preview,
  PurgeMode,
  PurgeOptions,
} from './test-users';

/**
 * The dashboard's client for the backend's admin API (#62).
 *
 * Server-only: ADMIN_API_SECRET is attached here and never reaches a browser.
 * The dashboard's own database connection stays read-only — every change to
 * test users happens in the backend, which re-checks every safety rule.
 */

/** Long enough for one 5-user chunk, even with slow RevenueCat lookups. */
const TIMEOUT_MS = 120_000;

export class AdminApiError extends Error {
  readonly status: number;
  readonly reason: string | null;

  // No parameter properties: `node --test` strips types and cannot run them.
  constructor(message: string, status: number, reason: string | null) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.reason = reason;
  }
}

export type AdminApiState = { ok: true } | { ok: false; problems: string[]; unset: boolean };

/** Whether the page can talk to the backend at all, for its setup notice. */
export function adminApiState(): AdminApiState {
  const config = adminApiConfig();
  if (!config.ok) return { ok: false, problems: config.problems, unset: false };
  if (!config.value.ADMIN_API_URL || !config.value.ADMIN_API_SECRET) {
    return { ok: false, problems: [], unset: true };
  }
  return { ok: true };
}

/** The backend's host (never the secret), so the page can say which backend it tried. */
export function adminApiHost(): string | null {
  const config = adminApiConfig();
  if (!config.ok || !config.value.ADMIN_API_URL) return null;
  try {
    return new URL(config.value.ADMIN_API_URL).host;
  } catch {
    return null;
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const config = adminApiConfig();
  if (!config.ok || !config.value.ADMIN_API_URL || !config.value.ADMIN_API_SECRET) {
    throw new AdminApiError('The admin API is not configured.', 0, 'not_configured');
  }

  const url = new URL(`/v1/admin/${path}`, config.value.ADMIN_API_URL);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${config.value.ADMIN_API_SECRET}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    // Host only in the log — never the secret or the full request.
    console.error(`[admin/api] ${method} ${url.pathname} unreachable:`, (error as Error).name);
    throw new AdminApiError('The backend could not be reached. Try again.', 0, 'unreachable');
  }

  const payload = (await res.json().catch(() => null)) as
    (T & { error?: { message?: string; details?: { reason?: string } } }) | null;
  if (!res.ok) {
    const reason = payload?.error?.details?.reason ?? null;
    const message =
      res.status === 401
        ? 'The backend refused the admin credentials. Check ADMIN_API_SECRET matches on both sides.'
        : res.status === 429
          ? 'Too many requests. Wait a minute and try again.'
          : res.status === 400 && payload?.error?.message
            ? payload.error.message
            : 'The backend could not do this. Check the backend log.';
    console.error(
      `[admin/api] ${method} ${url.pathname} → ${res.status}${reason ? ` (${reason})` : ''}`,
    );
    throw new AdminApiError(message, res.status, reason);
  }
  if (payload === null)
    throw new AdminApiError('The backend sent an empty reply.', res.status, null);
  return payload;
}

export function listTestUsers(
  filter: CandidateFilter,
  limit: number,
  offset: number,
): Promise<CandidateList> {
  const query = new URLSearchParams({ filter, limit: String(limit), offset: String(offset) });
  return call('GET', `sandbox-users?${query}`);
}

export function previewTestUsers(
  mode: PurgeMode,
  userIds: string[],
  options: PurgeOptions,
): Promise<Preview> {
  return call('POST', 'sandbox-users/preview', { mode, userIds, options });
}

export function executeTestUsers(input: {
  token: string;
  confirm: string;
  actor: string;
  userIds: string[];
  actionId?: string;
}): Promise<ExecuteResult> {
  return call('POST', 'sandbox-users/execute', input);
}

export function markInternal(input: {
  userId: string;
  note?: string;
  actor: string;
}): Promise<{ actionId: string; outcome: 'marked' | 'already_internal' }> {
  return call('POST', 'internal-accounts', input);
}
