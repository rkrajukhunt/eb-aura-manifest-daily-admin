import 'server-only';

import { NextResponse } from 'next/server';

import { adminState } from './auth';
import { ConfigError } from './env';

/**
 * Wraps a GET Route Handler under /api/admin: only a signed-in admin gets
 * data (401 / 403 otherwise, never a redirect, so TanStack Query sees a real
 * error), responses are never cached by the browser or a proxy, and a missing
 * env variable comes back as 503 with the variable NAMES only.
 */
export function adminGet<C = unknown>(
  handler: (searchParams: URLSearchParams, context: C) => Promise<unknown>,
) {
  return async function GET(request: Request, context: C): Promise<Response> {
    const state = await adminState();
    if (state.status !== 'admin') {
      return NextResponse.json(
        { error: state.status === 'signed-out' ? 'Sign in required' : 'Not an admin' },
        { status: state.status === 'signed-out' ? 401 : 403, headers: NO_STORE },
      );
    }
    try {
      const data = await handler(new URL(request.url).searchParams, context);
      return NextResponse.json(data, { headers: NO_STORE });
    } catch (error) {
      if (error instanceof NotFoundError) {
        return NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE });
      }
      if (error instanceof ConfigError) {
        return NextResponse.json(
          { error: 'Not configured', problems: error.problems },
          { status: 503, headers: NO_STORE },
        );
      }
      console.error('[admin/api]', error instanceof Error ? error.message : error);
      return NextResponse.json({ error: 'Query failed' }, { status: 500, headers: NO_STORE });
    }
  };
}

/** Thrown by a handler when the record (a user, say) does not exist: a 404. */
export class NotFoundError extends Error {
  constructor() {
    super('Not found');
    this.name = 'NotFoundError';
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' };

/** URLSearchParams → the `RawSearchParams` shape the lib parsers take. */
export function rawParams(searchParams: URLSearchParams): Record<string, string> {
  return Object.fromEntries(searchParams.entries());
}
