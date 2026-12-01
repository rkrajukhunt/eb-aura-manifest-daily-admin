import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseVoiceForm, suggestKey, voicePatch, type AdminVoice } from './voices.ts';

const good = {
  key: 'nova',
  name: 'Nova',
  tagline: 'Bright and calm',
  gender: 'female',
  accent: 'American',
  premium: true,
  providerVoiceId: 'NovaVoiceId123',
  active: true,
  sortOrder: 90,
  speed: 0.9,
};

test('parses a valid new voice', () => {
  const parsed = parseVoiceForm(good, 'create');
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.value.key, 'nova');
});

test('refuses a bad key, the reserved key, and a bad ElevenLabs id', () => {
  const bad = parseVoiceForm({ ...good, key: 'Nova Voice', providerVoiceId: 'xx' }, 'create');
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.ok(bad.errors.key);
    assert.ok(bad.errors.providerVoiceId);
  }
  const own = parseVoiceForm({ ...good, key: 'own' }, 'create');
  assert.equal(own.ok, false);
});

test('an edit ignores the key', () => {
  const parsed = parseVoiceForm({ ...good, key: '' }, 'edit');
  assert.equal(parsed.ok, true);
});

test('refuses a speed outside 0.7–1.2', () => {
  const parsed = parseVoiceForm({ ...good, speed: 2 }, 'create');
  assert.equal(parsed.ok, false);
});

test('suggests a key from the name', () => {
  assert.equal(suggestKey('Sakshi – Warm Bedtime Storyteller'), 'sakshi-warm-bedtime-storyteller');
  assert.equal(suggestKey('  9 Lives '), 'lives');
});

test('the patch carries only what changed', () => {
  const before: AdminVoice = {
    ...good,
    gender: 'female',
    isDefault: false,
    voiceSettings: {
      stability: 0.65,
      similarityBoost: 0.75,
      style: 0,
      speed: 0.9,
      useSpeakerBoost: true,
    },
    previewPath: null,
    updatedBy: null,
    updatedAt: null,
  };
  const { key: _key, ...input } = good;
  assert.deepEqual(voicePatch(before, { ...input, gender: 'female', active: false }), {
    active: false,
  });
  assert.deepEqual(voicePatch(before, { ...input, gender: 'female', speed: 1 }), {
    voiceSettings: { speed: 1 },
  });
});
