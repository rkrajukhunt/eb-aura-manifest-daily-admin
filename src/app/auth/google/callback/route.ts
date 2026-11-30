import { NextResponse, type NextRequest } from 'next/server';

import { startSession } from '@/lib/auth';
import { googleSignIn } from '@/lib/env';
import {
  checkIdTokenClaims,
  decodeAttempt,
  decodeJwtPayload,
  emailAllowed,
  GOOGLE_TOKEN_URL,
  OAUTH_COOKIE,
  parseAllowList,
  sameToken,
} from '@/lib/google-auth';
import { safeNextPath } from '@/lib/session';

function toLogin(request: NextRequest, error: string): NextResponse {
  const response = NextResponse.redirect(new URL(`/login?error=${error}`, request.url));
  response.cookies.delete({ name: OAUTH_COOKIE, path: '/auth/google' });
  return response;
}

/**
 * The browser arrives here from Google, a cross-site navigation, so a strict
 * session cookie set now would not be sent on a plain redirect onwards. A
 * same-site page that moves on by itself avoids that, and keeps the session
 * cookie `SameSite=Strict`.
 */
function continuePage(next: string): NextResponse {
  const target = safeNextPath(next);
  const escaped = target.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  const response = new NextResponse(
    `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${escaped}"><title>Signing in…</title><p>Signing in… <a href="${escaped}">Continue</a></p>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );
  response.cookies.delete({ name: OAUTH_COOKIE, path: '/auth/google' });
  return response;
}

/**
 * Step 2 of Google sign-in (#28 item 10): check the state, exchange the code
 * for an ID token server-to-server, check its claims and the allow list, then
 * start an admin session that carries the email.
 */
export async function GET(request: NextRequest) {
  const config = googleSignIn();
  if (
    !config.ok ||
    !config.value.enabled ||
    !config.value.clientId ||
    !config.value.clientSecret ||
    !config.value.redirectUri
  ) {
    return toLogin(request, 'google_off');
  }

  const params = request.nextUrl.searchParams;
  const attempt = decodeAttempt(request.cookies.get(OAUTH_COOKIE)?.value);
  const state = params.get('state') ?? '';
  const code = params.get('code');
  if (!attempt || !sameToken(state, attempt.state)) return toLogin(request, 'google_expired');
  if (params.get('error') || !code) return toLogin(request, 'google_failed');

  let idToken: string | undefined;
  try {
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.value.clientId,
        client_secret: config.value.clientSecret,
        redirect_uri: config.value.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: attempt.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.warn(`[admin/google] token exchange failed: HTTP ${res.status}`);
      return toLogin(request, 'google_failed');
    }
    const body = (await res.json()) as { id_token?: unknown };
    idToken = typeof body.id_token === 'string' ? body.id_token : undefined;
  } catch (error) {
    console.warn(`[admin/google] token exchange threw: ${(error as Error).name}`);
    return toLogin(request, 'google_failed');
  }

  const check = checkIdTokenClaims(
    idToken ? decodeJwtPayload(idToken) : null,
    config.value.clientId,
  );
  if (!check.ok) {
    console.warn(`[admin/google] id token rejected: ${check.reason}`);
    return toLogin(request, 'google_failed');
  }
  if (!emailAllowed(check.email, parseAllowList(config.value.allowedEmails ?? ''))) {
    // The email is logged so an admin can see who tried; it never goes in the URL.
    console.warn(`[admin/google] not on the allow list: ${check.email}`);
    return toLogin(request, 'google_not_allowed');
  }

  await startSession(check.email);
  console.warn(`[admin/google] signed in: ${check.email}`);
  return continuePage(attempt.next);
}
