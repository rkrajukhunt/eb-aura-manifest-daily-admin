import 'server-only';

import { auth, currentUser } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { cache } from 'react';

import { hasAdminRole } from './admin-role';
import { clerkConfig } from './env';

/**
 * Admin authentication for Server Components, Route Handlers and Server
 * Functions, on top of Clerk.
 *
 * Who is an admin: a Clerk user whose public metadata says `role: "admin"`.
 * Sign-up is switched off in the Clerk dashboard (Restricted mode), so the
 * only accounts that exist are the ones you invite; the role is a second,
 * independent guard in case someone is invited for another reason.
 *
 * The proxy (src/proxy.ts) already turns signed-out requests away, but Next's
 * own guidance is to never rely on it alone — a matcher change or a moved
 * Server Function silently drops its coverage. So every page and action
 * calls `requireAdmin()` itself.
 */

export interface AdminSession {
  userId: string;
  /** The admin's primary email: named in the audit log and the server log. */
  identity: string;
}

export type AdminState =
  { status: 'admin'; session: AdminSession } | { status: 'signed-out' } | { status: 'not-admin' };

/**
 * The current visitor's standing, once per request.
 *
 * Fast path: when the Clerk session token carries the admin's metadata and
 * email (Clerk dashboard → Sessions → Customize session token, see README),
 * the answer comes from the signed token alone, with no network call. A role
 * change then applies within a minute, when Clerk refreshes the token.
 * Otherwise one Clerk API lookup (`currentUser`) decides, which adds a round
 * trip to every page change.
 */
export const adminState = cache(async (): Promise<AdminState> => {
  if (!clerkConfig().ok) return { status: 'signed-out' };
  const { userId, sessionClaims } = await auth();
  if (!userId) return { status: 'signed-out' };

  const claims = sessionClaims as { metadata?: unknown; email?: unknown } | null;
  if (claims?.metadata !== undefined && typeof claims.email === 'string' && claims.email) {
    return hasAdminRole(claims.metadata)
      ? { status: 'admin', session: { userId, identity: claims.email } }
      : { status: 'not-admin' };
  }

  const user = await currentUser();
  if (!user || !hasAdminRole(user.publicMetadata)) return { status: 'not-admin' };
  const email =
    user.primaryEmailAddress?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? user.id;
  return { status: 'admin', session: { userId: user.id, identity: email } };
});

/** The signed-in admin's session, or null. */
export async function currentAdmin(): Promise<AdminSession | null> {
  const state = await adminState();
  return state.status === 'admin' ? state.session : null;
}

/** Who to name in a change log: the admin's email. */
export async function adminIdentity(): Promise<string | null> {
  return (await currentAdmin())?.identity ?? null;
}

/** Sends anyone who is not a signed-in admin away; returns the admin otherwise. */
export async function requireAdmin(): Promise<AdminSession> {
  const state = await adminState();
  if (state.status === 'admin') return state.session;
  redirect(state.status === 'not-admin' ? '/not-authorized' : '/sign-in');
}
