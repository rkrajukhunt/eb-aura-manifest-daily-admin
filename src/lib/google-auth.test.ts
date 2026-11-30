import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseGoogleSignIn } from './env.ts';
import {
  authorizationUrl,
  checkIdTokenClaims,
  decodeAttempt,
  decodeJwtPayload,
  emailAllowed,
  encodeAttempt,
  hostedDomainHint,
  parseAllowList,
  pkceChallenge,
  randomToken,
  sameToken,
} from './google-auth.ts';
import { createSessionToken, readSessionToken, verifySessionToken } from './session.ts';

const material = {
  sessionSecret: 's'.repeat(40),
  password: 'correct horse battery staple',
};

describe('session tokens with an identity (#28 item 10)', () => {
  it('carries the signed-in email, inside the signature', async () => {
    const token = await createSessionToken(material, 60_000, 1_000, 'mehul@emperorbrains.com');
    assert.deepEqual(await readSessionToken(token, material, 2_000), {
      identity: 'mehul@emperorbrains.com',
    });
    assert.equal(await verifySessionToken(token, material, 2_000), true);
  });

  it('still reads shared-password sessions, with no identity', async () => {
    const token = await createSessionToken(material, 60_000, 1_000);
    assert.deepEqual(await readSessionToken(token, material, 2_000), { identity: null });
  });

  it('rejects a token whose identity was swapped for someone else', async () => {
    const token = await createSessionToken(material, 60_000, 1_000, 'someone@example.com');
    const parts = token.split('.');
    const other = Buffer.from('boss@emperorbrains.com').toString('base64url');
    const forged = [parts[0], parts[1], parts[2], other, parts[4]].join('.');
    assert.equal(await readSessionToken(forged, material, 2_000), null);
  });

  it('rejects an expired one, and a v1 marker on a five-part token', async () => {
    const token = await createSessionToken(material, 60_000, 1_000, 'a@b.co');
    assert.equal(await readSessionToken(token, material, 70_000), null);
    assert.equal(await readSessionToken(token.replace(/^v2/, 'v1'), material, 2_000), null);
  });
});

describe('allow list', () => {
  const list = parseAllowList(' Mehul@Example.com, @emperorbrains.com  not-an-email ');

  it('keeps emails and @domains, lower-cased, and drops junk', () => {
    assert.deepEqual(list, ['mehul@example.com', '@emperorbrains.com']);
  });

  it('allows exact emails and whole domains only', () => {
    assert.equal(emailAllowed('MEHUL@example.com', list), true);
    assert.equal(emailAllowed('raju@emperorbrains.com', list), true);
    assert.equal(emailAllowed('raju@emperorbrains.com.evil.io', list), false);
    assert.equal(emailAllowed('raju@notemperorbrains.com', list), false);
    assert.equal(emailAllowed('other@example.com', list), false);
    assert.equal(emailAllowed('@emperorbrains.com', list), false);
    assert.equal(emailAllowed('nobody', list), false);
  });

  it('pre-selects the domain at Google only for a single-domain list', () => {
    assert.equal(hostedDomainHint(['@emperorbrains.com']), 'emperorbrains.com');
    assert.equal(hostedDomainHint(list), null);
  });
});

describe('PKCE and the authorization URL', () => {
  it('matches the RFC 7636 example challenge', async () => {
    assert.equal(
      await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('asks for openid email with S256, state and the redirect URI', () => {
    const url = new URL(
      authorizationUrl({
        clientId: 'client-123',
        redirectUri: 'https://admin.example.com/auth/google/callback',
        state: 'state-abc',
        codeChallenge: 'challenge-xyz',
        hostedDomain: 'emperorbrains.com',
      }),
    );
    assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(url.searchParams.get('scope'), 'openid email');
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(url.searchParams.get('state'), 'state-abc');
    assert.equal(url.searchParams.get('hd'), 'emperorbrains.com');
  });

  it('makes long random tokens and compares them exactly', () => {
    const a = randomToken();
    assert.ok(a.length >= 43);
    assert.notEqual(a, randomToken());
    assert.equal(sameToken(a, a), true);
    assert.equal(sameToken(a, `${a.slice(0, -1)}x`), false);
    assert.equal(sameToken('', ''), false);
  });
});

describe('the sign-in attempt cookie', () => {
  it('round-trips, and refuses anything tampered or short', () => {
    const attempt = { state: 'a'.repeat(43), verifier: 'b'.repeat(64), next: '/users' };
    assert.deepEqual(decodeAttempt(encodeAttempt(attempt)), attempt);
    assert.equal(decodeAttempt(encodeAttempt({ ...attempt, state: 'short' })), null);
    assert.equal(decodeAttempt('not base64!'), null);
    assert.equal(decodeAttempt(undefined), null);
  });
});

describe('ID token claims', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const good = {
    iss: 'https://accounts.google.com',
    aud: 'client-123',
    exp: now / 1000 + 300,
    email: 'Mehul@EmperorBrains.com',
    email_verified: true,
  };
  const jwt = (claims: object) =>
    `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;

  it('accepts a fresh, verified token for this client, lower-casing the email', () => {
    assert.deepEqual(checkIdTokenClaims(decodeJwtPayload(jwt(good)), 'client-123', now), {
      ok: true,
      email: 'mehul@emperorbrains.com',
    });
  });

  it('refuses the wrong issuer, audience, an expired or unverified token, or garbage', () => {
    const check = (claims: object) =>
      checkIdTokenClaims(decodeJwtPayload(jwt(claims)), 'client-123', now);
    assert.deepEqual(check({ ...good, iss: 'https://evil.example' }), {
      ok: false,
      reason: 'issuer',
    });
    assert.deepEqual(check({ ...good, aud: 'other-client' }), { ok: false, reason: 'audience' });
    assert.deepEqual(check({ ...good, exp: now / 1000 - 1 }), { ok: false, reason: 'expired' });
    assert.deepEqual(check({ ...good, email_verified: false }), {
      ok: false,
      reason: 'unverified',
    });
    assert.deepEqual(checkIdTokenClaims(decodeJwtPayload('garbage'), 'client-123', now), {
      ok: false,
      reason: 'malformed',
    });
  });
});

describe('parseGoogleSignIn', () => {
  it('is off, with the password form, when nothing is set', () => {
    const parsed = parseGoogleSignIn({});
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.value.enabled, false);
      assert.equal(parsed.value.passwordLogin, true);
    }
  });

  it('turns the password form off when Google is on, unless kept', () => {
    const env = {
      ADMIN_GOOGLE_CLIENT_ID: 'client-1234567',
      ADMIN_GOOGLE_CLIENT_SECRET: 'secret-1234567',
      ADMIN_ALLOWED_EMAILS: '@emperorbrains.com',
      ADMIN_PUBLIC_URL: 'https://admin.example.com/',
    };
    const on = parseGoogleSignIn(env);
    assert.equal(on.ok, true);
    if (on.ok) {
      assert.equal(on.value.enabled, true);
      assert.equal(on.value.passwordLogin, false);
      assert.equal(on.value.redirectUri, 'https://admin.example.com/auth/google/callback');
    }
    const kept = parseGoogleSignIn({ ...env, ADMIN_PASSWORD_LOGIN: 'on' });
    assert.equal(kept.ok && kept.value.passwordLogin, true);
  });

  it('names what is missing, never values', () => {
    const parsed = parseGoogleSignIn({
      ADMIN_GOOGLE_CLIENT_ID: 'client-1234567',
      ADMIN_PUBLIC_URL: 'http://admin.example.com',
    });
    assert.equal(parsed.ok, false);
    if (!parsed.ok) {
      const text = parsed.problems.join(' ');
      assert.match(text, /ADMIN_GOOGLE_CLIENT_ID and ADMIN_GOOGLE_CLIENT_SECRET/);
      assert.match(text, /ADMIN_ALLOWED_EMAILS/);
      assert.match(text, /ADMIN_PUBLIC_URL must be https/);
      assert.doesNotMatch(text, /client-1234567/);
    }
  });
});
