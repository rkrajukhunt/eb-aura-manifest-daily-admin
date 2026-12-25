import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatAudioLength,
  formatBytes,
  formatChars,
  parseCostParams,
  providerLabel,
} from './costs.ts';

describe('parseCostParams (#28)', () => {
  it('defaults to 30 days and accepts only known ranges', () => {
    assert.deepEqual(parseCostParams({}), { range: '30d' });
    assert.deepEqual(parseCostParams({ range: '7d' }), { range: '7d' });
    assert.deepEqual(parseCostParams({ range: '1y' }), { range: '30d' });
  });
});

describe('formatBytes', () => {
  it('uses binary units with sensible precision', () => {
    assert.equal(formatBytes(0), '0 B');
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(1536), '1.50 KB');
    assert.equal(formatBytes(15 * 1024 * 1024), '15.0 MB');
    assert.equal(formatBytes(250 * 1024 * 1024), '250 MB');
    assert.equal(formatBytes(3 * 1024 ** 3), '3.00 GB');
  });

  it('shows a dash for nothing usable', () => {
    assert.equal(formatBytes(null), '—');
    assert.equal(formatBytes(-1), '—');
    assert.equal(formatBytes(Number.NaN), '—');
  });
});

describe('formatChars and formatAudioLength', () => {
  it('shortens character counts', () => {
    assert.equal(formatChars(950), '950');
    assert.equal(formatChars(2500), '2.5k');
    assert.equal(formatChars(48_200), '48k');
    assert.equal(formatChars(1_234_567), '1.23M');
  });

  it('reads audio length in seconds, minutes or hours', () => {
    assert.equal(formatAudioLength(42_000), '42 s');
    assert.equal(formatAudioLength(3_725_000), '62 min');
    assert.equal(formatAudioLength(3 * 3_600_000), '3.0 h');
  });

  it('names providers', () => {
    assert.equal(providerLabel('elevenlabs'), 'ElevenLabs');
    assert.equal(providerLabel('inworld'), 'Inworld');
    assert.equal(providerLabel('someone'), 'someone');
  });
});
