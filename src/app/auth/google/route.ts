import { NextResponse, type NextRequest } from 'next/server';

import { googleSignIn } from '@/lib/env';
import {
  authorizationUrl,
  encodeAttempt,
  hostedDomainHint,
  OAUTH_COOKIE,
  OAUTH_COOKIE_MAX_AGE_S,
  parseAllowList,
  pkceChallenge,
  randomToken,
} from '@/lib/google-auth';
import { safeNextPath } from '@/lib/session';

/**
 * Step 1 of Google sign-in (#28 item 10): remember a random state and a PKCE
 * verifier in a short-lived httpOnly cookie, then send the browser to Google.
 */
export async function GET(request: NextRequest) {
  const config = googleSignIn();
  if (!config.ok || !config.value.enabled || !config.value.clientId || !config.value.redirectUri) {
    return NextResponse.redirect(new URL('/login?error=google_off', request.url));
  }

  const state = randomToken();
  const verifier = randomToken(48);
  const next = safeNextPath(request.nextUrl.searchParams.get('next'));
  const target = authorizationUrl({
    clientId: config.value.clientId,
    redirectUri: config.value.redirectUri,
    state,
    codeChallenge: await pkceChallenge(verifier),
    hostedDomain: hostedDomainHint(parseAllowList(config.value.allowedEmails ?? '')),
  });

  const response = NextResponse.redirect(target);
  response.cookies.set(OAUTH_COOKIE, encodeAttempt({ state, verifier, next }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    // Lax, not strict: it must come back on Google's redirect to the callback.
    sameSite: 'lax',
    path: '/auth/google',
    maxAge: OAUTH_COOKIE_MAX_AGE_S,
  });
  return response;
}
