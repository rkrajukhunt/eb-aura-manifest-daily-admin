import { NextResponse, type NextRequest } from 'next/server';

import { authConfig } from './lib/env';
import { safeNextPath, SESSION_COOKIE, verifySessionToken } from './lib/session';

/**
 * First line of the admin gate: any request without a valid session cookie is
 * sent to /login before a page renders. Pages and Server Functions check again
 * themselves (lib/auth.ts) — this is the fast path, not the only one.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // The sign-in pages themselves, and Google's two-step sign-in (#28 item 10).
  if (
    pathname === '/login' ||
    pathname === '/auth/google' ||
    pathname === '/auth/google/callback'
  ) {
    return NextResponse.next();
  }

  const config = authConfig();
  const signedIn =
    config.ok &&
    (await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value, {
      sessionSecret: config.value.ADMIN_SESSION_SECRET,
      password: config.value.ADMIN_PASSWORD,
    }));
  if (signedIn) return NextResponse.next();

  const login = request.nextUrl.clone();
  login.pathname = '/login';
  login.search = '';
  const next = safeNextPath(`${pathname}${search}`);
  if (next !== '/') login.searchParams.set('next', next);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except Next's own assets and the two public metadata files.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)'],
};
