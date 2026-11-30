import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { authConfig } from './env';
import { createSessionToken, readSessionToken, SESSION_COOKIE, type AdminSession } from './session';

/**
 * Admin authentication for Server Components and Server Functions.
 *
 * The proxy (src/proxy.ts) already turns unauthenticated page requests away,
 * but Next's own guidance is to never rely on it alone — a matcher change or a
 * moved Server Function silently drops its coverage. So every page and action
 * calls `requireAdmin()` itself.
 */

/** The signed-in admin's session, or null. One read per request. */
export const currentAdmin = cache(async (): Promise<AdminSession | null> => {
  const config = authConfig();
  if (!config.ok) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return readSessionToken(token, {
    sessionSecret: config.value.ADMIN_SESSION_SECRET,
    password: config.value.ADMIN_PASSWORD,
  });
});

export const isAdmin = cache(async (): Promise<boolean> => (await currentAdmin()) !== null);

/**
 * Who to name in a change log (#28 item 10): the Google email when the admin
 * signed in with Google, null for the shared password (the form then asks).
 */
export async function adminIdentity(): Promise<string | null> {
  return (await currentAdmin())?.identity ?? null;
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect('/login');
}

/** Starts a session; `identity` is the Google email, omitted for the shared password. */
export async function startSession(identity?: string): Promise<void> {
  const config = authConfig();
  if (!config.ok) throw new Error('Admin auth is not configured');
  const ttlMs = config.value.ADMIN_SESSION_HOURS * 3_600_000;
  const token = await createSessionToken(
    { sessionSecret: config.value.ADMIN_SESSION_SECRET, password: config.value.ADMIN_PASSWORD },
    ttlMs,
    Date.now(),
    identity ?? null,
  );
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    // `next dev` serves plain http on localhost; everywhere else it is https.
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: Math.floor(ttlMs / 1000),
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
