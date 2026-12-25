import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

import { hasAdminRole } from './lib/admin-role';
import { clerkConfig } from './lib/env';

/**
 * First line of the admin gate, on Clerk: a signed-out request is sent to
 * /sign-in before a page renders, and a signed-in user without the admin role
 * is sent to /not-authorized. Pages, Route Handlers and Server Functions
 * check again themselves (lib/auth.ts) — this is the fast path, not the only
 * one.
 *
 * Also sets the Content-Security-Policy: our own strict policy, merged by
 * Clerk with the few Clerk origins its sign-in needs.
 */

const dev = process.env.NODE_ENV !== 'production';

/** The backend's origin, which serves the voice previews the Voices page plays. */
function backendOrigin(): string[] {
  try {
    return process.env.ADMIN_API_URL ? [new URL(process.env.ADMIN_API_URL).origin] : [];
  } catch {
    return [];
  }
}

/**
 * Where the Voices page may play audio from: our backend's previews, and
 * ElevenLabs' own library samples for voices that have no preview of ours yet.
 * Inworld's samples arrive from our backend as data: URLs.
 * Without this, default-src 'self' blocks every preview.
 */
const MEDIA_SRC = [
  "'self'",
  'data:',
  ...backendOrigin(),
  'https://storage.googleapis.com',
  'https://api.elevenlabs.io',
  'https://api.us.elevenlabs.io',
];

/**
 * Supabase Storage, for the one thing the browser does there directly: PUT a
 * file to the one-time signed upload link the backend hands out (Library
 * uploads). The dashboard has no Supabase URL of its own, so this allows the
 * hosted project domain rather than one project.
 */
const SUPABASE_STORAGE = 'https://*.supabase.co';

const CSP_DIRECTIVES = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:'],
  'font-src': ["'self'"],
  'media-src': MEDIA_SRC,
  'connect-src': ["'self'", SUPABASE_STORAGE, ...(dev ? ['ws:', 'wss:'] : [])],
  'frame-ancestors': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'object-src': ["'none'"],
};

/** The policy without Clerk, for the "not configured" page. */
const FALLBACK_CSP = Object.entries(CSP_DIRECTIVES)
  .map(([name, values]) => `${name} ${values.join(' ')}`)
  .join('; ');

const isPublic = createRouteMatcher(['/sign-in(.*)', '/not-authorized']);

const withClerk = clerkMiddleware(
  async (auth, request) => {
    if (isPublic(request)) return;
    const { userId, sessionClaims, redirectToSignIn } = await auth();
    if (!userId) return redirectToSignIn({ returnBackUrl: request.url });
    // Fast path only when the session token carries the metadata (Clerk
    // dashboard → Sessions → customize token: {"metadata": "{{user.public_metadata}}"}).
    // Without it, requireAdmin() makes the decision on the server.
    const metadata = (sessionClaims as { metadata?: unknown } | null)?.metadata;
    if (metadata !== undefined && !hasAdminRole(metadata)) {
      return NextResponse.redirect(new URL('/not-authorized', request.url));
    }
  },
  { signInUrl: '/sign-in', contentSecurityPolicy: { directives: CSP_DIRECTIVES } },
);

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (clerkConfig().ok) return withClerk(request, event);

  // Clerk keys missing: nothing is reachable except the sign-in page, which
  // names the missing variables.
  const response =
    request.nextUrl.pathname === '/sign-in'
      ? NextResponse.next()
      : NextResponse.redirect(new URL('/sign-in', request.url));
  response.headers.set('Content-Security-Policy', FALLBACK_CSP);
  return response;
}

export const config = {
  // Everything except Next's own assets and the two public metadata files.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)'],
};
