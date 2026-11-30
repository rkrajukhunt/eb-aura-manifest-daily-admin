import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseAppConfigForm } from './app-config.ts';
import { formLike } from './form-values.ts';
import { parseSwitchesForm } from './switches.ts';

describe('formLike', () => {
  it('reads strings as they are, true as a ticked box, false and missing as absent', () => {
    const form = formLike({ a: 'x', on: true, off: false });
    assert.equal(form.get('a'), 'x');
    assert.equal(form.get('on'), 'on');
    assert.equal(form.get('off'), null);
    assert.equal(form.get('missing'), null);
  });
});

describe('client form values through the server parsers', () => {
  const versions = {
    platform: 'ios',
    revision: '2026-11-30 10:00:00.123456+00',
    minVersion: '1.4.0',
    latestVersion: '1.5.0',
    storeUrl: 'https://apps.apple.com/app/id1',
    message: '',
  };

  it('refuses to raise the minimum without the confirmation', () => {
    const parsed = parseAppConfigForm(formLike({ ...versions, confirmRaise: false }), '1.3.0');
    assert.equal(parsed.ok, false);
    assert.ok(!parsed.ok && parsed.errors.confirmRaise);
  });

  it('raises the minimum once confirmed', () => {
    const parsed = parseAppConfigForm(formLike({ ...versions, confirmRaise: true }), '1.3.0');
    assert.equal(parsed.ok, true);
    assert.ok(parsed.ok && parsed.value.message === null);
  });

  it('reads the switches the way the old checkboxes posted them', () => {
    const parsed = parseSwitchesForm(
      formLike({
        maintenanceEnabled: false,
        maintenanceMessage: '',
        ambientMusicEnabled: true,
        generationPaused: true,
        generationPausedMessage: 'Back soon',
        ttsProvider: 'default',
        updatedBy: 'admin@example.com',
        revision: '2026-11-30 10:00:00+00',
      }),
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.value.maintenanceEnabled, false);
    assert.equal(parsed.value.ambientMusicEnabled, true);
    assert.equal(parsed.value.generationPaused, true);
    assert.equal(parsed.value.generationPausedMessage, 'Back soon');
    assert.equal(parsed.value.ttsProvider, null);
  });
});
