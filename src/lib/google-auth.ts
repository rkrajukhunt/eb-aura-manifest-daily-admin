/**
 * Google sign-in for admins (#28 item 10): each admin signs in as themselves,
 * and only allow-listed emails get in. Two-step verification comes from their
 * Google account.
 *
 * The flow is OAuth 2.0 authorization code with PKCE and a `state` check:
 *   1. /auth/google: a random state and PKCE verifier go in a short-lived
 *      httpOnly cookie; the browser is sent to Google.
 *   2. /auth/google/callback: the state must match the cookie; the code is
 *      exchanged server-to-server (with the client secret and the verifier)
 *      for an ID token; its claims are checked here; the email must be on the
 *      allow list. Then a normal admin session starts, carrying the email.
 *
 * The ID token comes straight from Google's token endpoint over TLS in a
 * request we authenticated, which is the case where Google says its signature
 * need not be re-verified; the claims (issuer, audience, expiry, verified
 * email) are still checked.
 *
 * Web Crypto only, like session.ts, so it runs in route handlers and tests.
 */

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const OAUTH_COOKIE = 'aura_admin_oauth';
/** How long a sign-in attempt may take at Google before it must start again. */
export const OAUTH_COOKIE_MAX_AGE_S = 600;

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** PKCE S256: base64url(sha256(verifier)). */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

/**
 * The allow list: exact emails and whole domains, comma or space separated,
 * e.g. `mehul@example.com, @emperorbrains.com`. Case-insensitive.
 */
export function parseAllowList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(/[\s,]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0 && (entry.startsWith('@') || entry.includes('@')));
}

export function emailAllowed(email: string, allowList: readonly string[]): boolean {
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf('@');
  if (at <= 0 || at === normalized.length - 1) return false;
  const domain = normalized.slice(at);
  return allowList.some((entry) =>
    entry.startsWith('@') ? entry === domain : entry === normalized,
  );
}

export function authorizationUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  /** Pre-selects the account when only one domain is allowed. */
  hostedDomain?: string | null;
}): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set('client_id', input.clientId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email');
  url.searchParams.set('state', input.state);
  url.searchParams.set('code_challenge', input.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'select_account');
  if (input.hostedDomain) url.searchParams.set('hd', input.hostedDomain);
  return url.toString();
}

/** The one domain to pre-select at Google, when the allow list is a single domain. */
export function hostedDomainHint(allowList: readonly string[]): string | null {
  const domains = allowList.filter((entry) => entry.startsWith('@'));
  return allowList.length === 1 && domains.length === 1 ? domains[0]!.slice(1) : null;
}

/** The middle part of a JWT, decoded. Null for anything malformed. */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const json = atob(parts[1].replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(json, (ch) => ch.charCodeAt(0));
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export type IdTokenCheck =
  | { ok: true; email: string }
  | { ok: false; reason: 'malformed' | 'issuer' | 'audience' | 'expired' | 'unverified' };

/** Checks the ID token claims Google documents for sign-in. */
export function checkIdTokenClaims(
  claims: Record<string, unknown> | null,
  clientId: string,
  now: number = Date.now(),
): IdTokenCheck {
  if (!claims) return { ok: false, reason: 'malformed' };
  if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') {
    return { ok: false, reason: 'issuer' };
  }
  const aud = claims.aud;
  if (!(aud === clientId || (Array.isArray(aud) && aud.includes(clientId)))) {
    return { ok: false, reason: 'audience' };
  }
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now) {
    return { ok: false, reason: 'expired' };
  }
  if (claims.email_verified !== true || typeof claims.email !== 'string' || !claims.email) {
    return { ok: false, reason: 'unverified' };
  }
  return { ok: true, email: claims.email.toLowerCase() };
}

/** What the oauth cookie holds between the two steps. */
export interface OAuthAttempt {
  state: string;
  verifier: string;
  next: string;
}

export function encodeAttempt(attempt: OAuthAttempt): string {
  return toBase64Url(encoder.encode(JSON.stringify(attempt)));
}

export function decodeAttempt(raw: string | undefined): OAuthAttempt | null {
  if (!raw || raw.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const json = atob(raw.replaceAll('-', '+').replaceAll('_', '/'));
    const value = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(json, (ch) => ch.charCodeAt(0))),
    );
    if (
      value &&
      typeof value.state === 'string' &&
      typeof value.verifier === 'string' &&
      typeof value.next === 'string' &&
      value.state.length >= 16 &&
      value.verifier.length >= 43
    ) {
      return { state: value.state, verifier: value.verifier, next: value.next };
    }
    return null;
  } catch {
    return null;
  }
}

/** Constant-time string equality for the state check. */
export function sameToken(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Messages for `/login?error=…`, so no detail of the failure leaks into the URL. */
export const LOGIN_ERRORS: Record<string, string> = {
  google_not_allowed: 'That Google account isn’t on the admin list. Ask an admin to add it.',
  google_failed: 'Google sign-in didn’t complete. Try again.',
  google_expired: 'That sign-in took too long or was opened twice. Start again.',
  google_off: 'Google sign-in isn’t set up on this server.',
};
