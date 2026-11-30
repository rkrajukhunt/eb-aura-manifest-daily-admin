/**
 * The admin session token, HMAC-SHA256 signed:
 *   `v1.<expiresAtMs>.<nonce>.<signature>`           shared-password session
 *   `v2.<expiresAtMs>.<nonce>.<identity>.<signature>` Google sign-in (#28 item 10);
 *     `identity` is the admin's email, base64url, inside the signature so it
 *     can't be swapped for someone else's. Stateless, so there is no session table to keep and nothing is ever
 * written to Aura's database.
 *
 * The signing key is derived from BOTH the session secret and the admin
 * password, so rotating either one signs every existing session out at once.
 *
 * Web Crypto only (no node:crypto), so the same code runs in the proxy, in
 * Server Functions and under `node --test`.
 */

export const SESSION_COOKIE = 'aura_admin_session';

const VERSION = 'v1';
const VERSION_IDENTITY = 'v2';
/** Longest email we accept as an identity (RFC 5321). */
const IDENTITY_MAX = 254;
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function signingKey(sessionSecret: string, password: string): Promise<CryptoKey> {
  // NUL can appear in neither env value, so the two cannot be re-split into a
  // different (secret, password) pair that yields the same key material.
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(`aura-admin-session\u0000${sessionSecret}\u0000${password}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export interface SessionKeyMaterial {
  sessionSecret: string;
  password: string;
}

export async function createSessionToken(
  material: SessionKeyMaterial,
  ttlMs: number,
  now: number = Date.now(),
  /** Who signed in (their email), for a Google sign-in; omit for the shared password. */
  identity?: string | null,
): Promise<string> {
  const expiresAt = Math.floor(now + ttlMs);
  const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  if (identity && identity.length > IDENTITY_MAX) throw new Error('identity too long');
  const payload = identity
    ? `${VERSION_IDENTITY}.${expiresAt}.${nonce}.${toBase64Url(encoder.encode(identity))}`
    : `${VERSION}.${expiresAt}.${nonce}`;
  const key = await signingKey(material.sessionSecret, material.password);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)));
  return `${payload}.${toBase64Url(signature)}`;
}

export interface AdminSession {
  /** The signed-in admin's email (Google sign-in), or null for the shared password. */
  identity: string | null;
}

/**
 * The session in an unexpired token this deployment signed, or null. Never
 * throws — any malformed cookie is simply "not signed in".
 * `crypto.subtle.verify` compares in constant time.
 */
export async function readSessionToken(
  token: string | undefined,
  material: SessionKeyMaterial,
  now: number = Date.now(),
): Promise<AdminSession | null> {
  if (!token || token.length > 1024) return null;

  const parts = token.split('.');
  let version: string;
  let expiresRaw: string;
  let nonce: string;
  let identityRaw: string | null = null;
  let signatureRaw: string;
  if (parts.length === 4) {
    [version, expiresRaw, nonce, signatureRaw] = parts as [string, string, string, string];
    if (version !== VERSION) return null;
  } else if (parts.length === 5) {
    [version, expiresRaw, nonce, identityRaw, signatureRaw] = parts as [
      string,
      string,
      string,
      string,
      string,
    ];
    if (version !== VERSION_IDENTITY) return null;
  } else {
    return null;
  }
  if (!/^\d{1,16}$/.test(expiresRaw) || !nonce) return null;

  const expiresAt = Number(expiresRaw);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) return null;

  // Canonical encoding only: base64 tolerates non-zero padding bits, so two
  // spellings could otherwise decode to the same signature.
  const signature = fromBase64Url(signatureRaw);
  if (!signature || toBase64Url(signature) !== signatureRaw) return null;

  let identity: string | null = null;
  if (identityRaw !== null) {
    const bytes = fromBase64Url(identityRaw);
    if (!bytes || toBase64Url(bytes) !== identityRaw) return null;
    identity = new TextDecoder().decode(bytes);
    if (!identity || identity.length > IDENTITY_MAX) return null;
  }

  const payload =
    identityRaw === null
      ? `${version}.${expiresRaw}.${nonce}`
      : `${version}.${expiresRaw}.${nonce}.${identityRaw}`;
  try {
    const key = await signingKey(material.sessionSecret, material.password);
    const ok = await crypto.subtle.verify('HMAC', key, signature, encoder.encode(payload));
    return ok ? { identity } : null;
  } catch {
    return null;
  }
}

/** True only for an unexpired token this deployment signed. Never throws. */
export async function verifySessionToken(
  token: string | undefined,
  material: SessionKeyMaterial,
  now: number = Date.now(),
): Promise<boolean> {
  return (await readSessionToken(token, material, now)) !== null;
}

/**
 * Constant-time password check: both sides are hashed to the same length
 * first, so neither the comparison nor an early length mismatch leaks timing.
 */
export async function passwordMatches(candidate: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(candidate)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0 && candidate.length > 0;
}

/**
 * Only same-site relative paths survive as a post-login destination, so the
 * login form can never be turned into an open redirect (`//evil.example`,
 * `/\evil.example`, `https://…`).
 */
export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string') return '/';
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  // No backslashes, no control characters (a CR/LF or NUL in a redirect target).
  for (const ch of next) {
    if (ch === '\\' || ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f) return '/';
  }
  if (next.startsWith('/login')) return '/';
  return next;
}
