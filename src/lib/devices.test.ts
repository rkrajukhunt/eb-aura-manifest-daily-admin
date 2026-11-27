import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  appVersionLabel,
  compareVersions,
  deviceAt,
  deviceLabel,
  deviceStatus,
  normalizeVersion,
  platformLabel,
  pushPermissionLabel,
  topWithOther,
} from './devices.ts';

describe('normalizeVersion', () => {
  it('accepts dotted numbers, with or without a leading v', () => {
    assert.equal(normalizeVersion('1.0.5'), '1.0.5');
    assert.equal(normalizeVersion(' v2.1 '), '2.1');
    assert.equal(normalizeVersion('3'), '3');
  });

  it('refuses anything else, so nothing odd reaches a query', () => {
    for (const bad of ['', '1.0.5-beta', "1'; drop", '1..2', '1.2.3.4.5', null, undefined]) {
      assert.equal(normalizeVersion(bad), null);
    }
  });
});

describe('compareVersions', () => {
  it('compares part by part, numerically', () => {
    assert.equal(compareVersions('1.0.10', '1.0.9'), 1);
    assert.equal(compareVersions('1.0.4', '1.0.5'), -1);
    assert.equal(compareVersions('2.0', '1.9.9'), 1);
  });

  it('treats missing parts as zero', () => {
    assert.equal(compareVersions('1.2', '1.2.0'), 0);
  });
});

describe('labels', () => {
  it('names the device and its OS', () => {
    assert.equal(
      deviceLabel({
        platform: 'ios',
        device_model: 'iPhone 13',
        os_name: 'iOS',
        os_version: '18.1',
      }),
      'iPhone 13 · iOS 18.1',
    );
    assert.equal(
      deviceLabel({ platform: 'android', device_model: null, os_name: null, os_version: null }),
      'Android',
    );
    assert.equal(
      deviceLabel({
        platform: 'android',
        device_model: 'moto g84 5G',
        os_name: null,
        os_version: '14',
      }),
      'moto g84 5G · Android 14',
    );
  });

  it('shows the app build next to the version', () => {
    assert.equal(appVersionLabel('1.0.5', '42'), '1.0.5 (42)');
    assert.equal(appVersionLabel('1.0.5', null), '1.0.5');
    assert.equal(appVersionLabel(null, null), '—');
  });

  it('labels platforms and push permission, with a dash for the unknown', () => {
    assert.equal(platformLabel('ios'), 'iOS');
    assert.equal(platformLabel('web'), '—');
    assert.equal(pushPermissionLabel('undetermined'), 'Not asked yet');
    assert.equal(pushPermissionLabel(null), '—');
  });
});

describe('deviceAt', () => {
  const phone = {
    id: 'phone',
    first_seen_at: '2026-11-01T00:00:00Z',
    last_seen_at: '2026-11-20T00:00:00Z',
  };
  const tablet = {
    id: 'tablet',
    first_seen_at: '2026-11-10T00:00:00Z',
    last_seen_at: '2026-11-25T00:00:00Z',
  };

  it('picks the install she had by then that was seen most recently', () => {
    assert.equal(deviceAt([phone, tablet], '2026-11-05T00:00:00Z')?.id, 'phone');
    assert.equal(deviceAt([phone, tablet], '2026-11-15T00:00:00Z')?.id, 'tablet');
  });

  it('falls back to the newest install when the job is older than every install', () => {
    assert.equal(deviceAt([phone, tablet], '2026-10-01T00:00:00Z')?.id, 'tablet');
  });

  it('is null with no devices', () => {
    assert.equal(deviceAt([], '2026-11-05T00:00:00Z'), null);
  });
});

describe('topWithOther', () => {
  it('keeps the largest rows and folds the rest into "Other"', () => {
    const rows = [
      { value: 'iOS 18.1', users: 5 },
      { value: 'Android 14', users: 9 },
      { value: 'Android 13', users: 2 },
      { value: 'iOS 17.5', users: 1 },
    ];
    assert.deepEqual(topWithOther(rows, 2), [
      { value: 'Android 14', users: 9 },
      { value: 'iOS 18.1', users: 5 },
      { value: 'Other', users: 3 },
    ]);
  });

  it('leaves a short list alone', () => {
    assert.equal(topWithOther([{ value: 'iOS 18.1', users: 1 }], 8).length, 1);
  });
});

describe('deviceStatus (#55)', () => {
  const NOW = Date.parse('2026-11-27T12:00:00Z');
  const base = {
    signed_out_at: null,
    last_seen_at: '2026-11-27T11:00:00Z',
    seen_rank: 1,
    replaced: false,
  };

  it('calls the newest install, still signed in, the current device', () => {
    assert.deepEqual(deviceStatus(base, NOW), { kind: 'current' });
  });

  it('says signed out when she signed out, whatever else is true', () => {
    const row = { ...base, signed_out_at: '2026-11-27T10:00:00Z', replaced: true };
    assert.deepEqual(deviceStatus(row, NOW), { kind: 'signed_out' });
  });

  it('flags an install replaced by a newer one on the same model (a reinstall)', () => {
    const row = { ...base, seen_rank: 2, replaced: true };
    assert.deepEqual(deviceStatus(row, NOW), { kind: 'probably_uninstalled', reason: 'replaced' });
  });

  it('flags an install not seen for 30 days, even her newest one', () => {
    const row = { ...base, last_seen_at: '2026-10-27T11:00:00Z' };
    assert.deepEqual(deviceStatus(row, NOW), { kind: 'probably_uninstalled', reason: 'stale' });
    const recent = { ...base, last_seen_at: '2026-10-29T12:00:00Z' };
    assert.deepEqual(deviceStatus(recent, NOW), { kind: 'current' });
  });

  it('leaves an older install that is still in use unlabelled (a second phone)', () => {
    assert.deepEqual(deviceStatus({ ...base, seen_rank: 2 }, NOW), { kind: 'other' });
  });
});
