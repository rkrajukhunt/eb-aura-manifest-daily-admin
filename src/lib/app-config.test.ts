import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { compareVersions, parseAppConfigForm, raisesMinimum } from './app-config.ts';

function form(values: Record<string, string>): { get(name: string): string | null } {
  return { get: (name) => values[name] ?? null };
}

const valid = {
  platform: 'ios',
  minVersion: '1.0.0',
  latestVersion: '1.0.6',
  storeUrl: 'https://apps.apple.com/app/id6795523727',
  message: '',
  revision: '2026-11-13 10:00:00.123456+00',
};

describe('compareVersions', () => {
  it('compares each part as a number', () => {
    assert.equal(compareVersions('1.0.10', '1.0.9'), 1);
    assert.equal(compareVersions('1.0.9', '1.0.10'), -1);
    assert.equal(compareVersions('1.1', '1.1.0'), 0);
  });

  it('returns null for anything that is not dotted numbers', () => {
    assert.equal(compareVersions('1.0.x', '1.0.0'), null);
    assert.equal(compareVersions('', '1.0.0'), null);
  });
});

describe('raisesMinimum', () => {
  it('is true only when the new minimum is above the saved one', () => {
    assert.equal(raisesMinimum('1.0.0', '1.0.6'), true);
    assert.equal(raisesMinimum('1.0.6', '1.0.6'), false);
    assert.equal(raisesMinimum('1.0.6', '1.0.0'), false);
    assert.equal(raisesMinimum('1.0.0', 'garbage'), false);
  });
});

describe('parseAppConfigForm', () => {
  it('accepts a valid form and trims the values', () => {
    const result = parseAppConfigForm(
      form({ ...valid, minVersion: ' 1.0.0 ', message: '  Fixes sign-in.  ' }),
      '1.0.0',
    );
    assert.deepEqual(result, {
      ok: true,
      value: {
        platform: 'ios',
        minVersion: '1.0.0',
        latestVersion: '1.0.6',
        storeUrl: 'https://apps.apple.com/app/id6795523727',
        message: 'Fixes sign-in.',
        revision: valid.revision,
      },
    });
  });

  it('stores an empty message as null, so the app uses its own copy', () => {
    const result = parseAppConfigForm(form(valid), '1.0.0');
    assert.equal(result.ok && result.value.message, null);
  });

  it('rejects an unknown platform', () => {
    const result = parseAppConfigForm(form({ ...valid, platform: 'web' }), '1.0.0');
    assert.equal(result.ok, false);
  });

  it('rejects versions that are not dotted numbers', () => {
    const result = parseAppConfigForm(form({ ...valid, latestVersion: '1.0.6-beta' }), '1.0.0');
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.errors.latestVersion);
  });

  it('rejects a minimum above the latest version (compared as numbers)', () => {
    const result = parseAppConfigForm(
      form({ ...valid, minVersion: '1.0.10', latestVersion: '1.0.9' }),
      '1.0.0',
    );
    assert.ok(!result.ok && result.errors.minVersion);
  });

  it('accepts 1.0.9 as a minimum below 1.0.10', () => {
    const result = parseAppConfigForm(
      form({ ...valid, minVersion: '1.0.9', latestVersion: '1.0.10', confirmRaise: 'on' }),
      '1.0.0',
    );
    assert.equal(result.ok, true);
  });

  it('only accepts https store links', () => {
    for (const storeUrl of ['market://details?id=x', 'http://example.com', 'not a url']) {
      const result = parseAppConfigForm(form({ ...valid, storeUrl }), '1.0.0');
      assert.ok(!result.ok && result.errors.storeUrl, storeUrl);
    }
  });

  it('caps the message at 280 characters', () => {
    const result = parseAppConfigForm(form({ ...valid, message: 'x'.repeat(281) }), '1.0.0');
    assert.ok(!result.ok && result.errors.message);
  });

  it('demands an explicit confirmation to raise the minimum (it blocks people)', () => {
    const raised = { ...valid, minVersion: '1.0.6' };

    const unconfirmed = parseAppConfigForm(form(raised), '1.0.0');
    assert.ok(!unconfirmed.ok && unconfirmed.errors.confirmRaise);

    const confirmed = parseAppConfigForm(form({ ...raised, confirmRaise: 'on' }), '1.0.0');
    assert.equal(confirmed.ok, true);
  });

  it('needs no confirmation to keep or lower the minimum', () => {
    const result = parseAppConfigForm(form({ ...valid, minVersion: '1.0.0' }), '1.0.5');
    assert.equal(result.ok, true);
  });

  it('requires the revision it was loaded with, for the stale-save check', () => {
    const result = parseAppConfigForm(form({ ...valid, revision: '' }), '1.0.0');
    assert.equal(result.ok, false);
  });
});
