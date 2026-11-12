import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createSessionToken,
  passwordMatches,
  safeNextPath,
  verifySessionToken,
} from './session.ts';

const material = { sessionSecret: 's'.repeat(40), password: 'correct horse battery' };
const HOUR = 3_600_000;

describe('session tokens', () => {
  it('verifies a token it signed', async () => {
    const token = await createSessionToken(material, HOUR);
    assert.equal(await verifySessionToken(token, material), true);
  });

  it('rejects an expired token', async () => {
    const now = Date.now();
    const token = await createSessionToken(material, HOUR, now);
    assert.equal(await verifySessionToken(token, material, now + HOUR + 1), false);
  });

  it('rejects a token after the password changes', async () => {
    const token = await createSessionToken(material, HOUR);
    assert.equal(
      await verifySessionToken(token, { ...material, password: 'a different password' }),
      false,
    );
  });

  it('rejects a token after the secret rotates', async () => {
    const token = await createSessionToken(material, HOUR);
    assert.equal(
      await verifySessionToken(token, { ...material, sessionSecret: 't'.repeat(40) }),
      false,
    );
  });

  it('rejects a token whose expiry was edited', async () => {
    const token = await createSessionToken(material, HOUR);
    const [v, exp, nonce, sig] = token.split('.') as [string, string, string, string];
    const forged = `${v}.${Number(exp) + 10 * HOUR}.${nonce}.${sig}`;
    assert.equal(await verifySessionToken(forged, material), false);
  });

  it('rejects a token whose signature was edited', async () => {
    const token = await createSessionToken(material, HOUR);
    const [payloadEnd, sig] = [token.lastIndexOf('.') + 1, token.slice(token.lastIndexOf('.') + 1)];
    // Every position, including the last char whose low bits are padding.
    for (let i = 0; i < sig.length; i += 1) {
      const swapped = sig[i] === 'A' ? 'Q' : 'A';
      const forged = `${token.slice(0, payloadEnd)}${sig.slice(0, i)}${swapped}${sig.slice(i + 1)}`;
      assert.equal(await verifySessionToken(forged, material), false, `position ${i}`);
    }
  });

  it('never throws on garbage', async () => {
    for (const junk of [
      undefined,
      '',
      'v1',
      'v1.x.y.z',
      'v2.9999999999999.abc.def',
      'v1.9999999999999.abc.!!!',
      'a'.repeat(5000),
    ]) {
      assert.equal(await verifySessionToken(junk, material), false, String(junk).slice(0, 30));
    }
  });

  it('mints a different token every time', async () => {
    const a = await createSessionToken(material, HOUR);
    const b = await createSessionToken(material, HOUR);
    assert.notEqual(a, b);
  });
});

describe('passwordMatches', () => {
  it('accepts only the exact password', async () => {
    assert.equal(await passwordMatches('correct horse battery', 'correct horse battery'), true);
    assert.equal(await passwordMatches('correct horse batter', 'correct horse battery'), false);
    assert.equal(await passwordMatches('Correct horse battery', 'correct horse battery'), false);
  });

  it('never accepts an empty password', async () => {
    assert.equal(await passwordMatches('', ''), false);
  });
});

describe('safeNextPath', () => {
  it('keeps same-site paths with their query', () => {
    assert.equal(safeNextPath('/users?active=24h'), '/users?active=24h');
    assert.equal(
      safeNextPath('/users/0b6c1f2e-1111-4222-8333-444455556666'),
      '/users/0b6c1f2e-1111-4222-8333-444455556666',
    );
  });

  it('refuses anything that could leave the site', () => {
    for (const evil of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '/users\n',
      '',
      null,
      42,
    ]) {
      assert.equal(safeNextPath(evil), '/', String(evil));
    }
  });

  it('never loops back to the login page', () => {
    assert.equal(safeNextPath('/login?next=/users'), '/');
  });
});
