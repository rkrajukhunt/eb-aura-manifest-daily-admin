import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  defaultNumber,
  filterLibrary,
  isNeutral,
  NEUTRAL_SETTINGS,
  parseVoiceForm,
  SETTING_HELP,
  settingsOf,
  suggestKey,
  voiceOrder,
  voicePatch,
  type AdminVoice,
  type Vendor,
  type VendorStatus,
} from './voices.ts';

const good = {
  key: 'nova',
  name: 'Nova',
  tagline: 'Bright and calm',
  gender: 'female',
  accent: 'American',
  premium: false,
  providerVoiceId: 'NovaVoiceId123',
  active: true,
  sortOrder: 90,
  stability: 0.5,
  similarityBoost: 0.75,
  style: 0,
  speed: 0.9,
  useSpeakerBoost: true,
  pace: 1,
  deliveryMode: 'BALANCED' as const,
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

test('refuses a pace outside 0.75–1, and defaults it to 1 (as spoken)', () => {
  assert.equal(parseVoiceForm({ ...good, pace: 0.5 }, 'create').ok, false);
  assert.equal(parseVoiceForm({ ...good, pace: 1.1 }, 'create').ok, false);
  const { pace: _pace, ...noPace } = good;
  const parsed = parseVoiceForm(noPace, 'create');
  assert.equal(parsed.ok && parsed.value.pace, 1);
});

test('defaults the speed to ElevenLabs’ 1', () => {
  const { speed: _speed, ...noSpeed } = good;
  const parsed = parseVoiceForm(noSpeed, 'create');
  assert.equal(parsed.ok && parsed.value.speed, 1);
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
      stability: 0.5,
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
  // `before` has no pace (a backend from before 2026-12-07): the form's default 1 is no change.
  assert.deepEqual(voicePatch(before, { ...input, gender: 'female', pace: 1 }), {});
  assert.deepEqual(voicePatch(before, { ...input, gender: 'female', pace: 0.8 }), {
    voiceSettings: { pace: 0.8 },
  });
  const paced = { ...before, voiceSettings: { ...before.voiceSettings, pace: 0.85 } };
  assert.deepEqual(voicePatch(paced, { ...input, gender: 'female', speed: 1, pace: 1 }), {
    voiceSettings: { speed: 1, pace: 1 },
  });
});

test('every setting defaults to ElevenLabs’ own when the form leaves it out', () => {
  const {
    stability: _s,
    similarityBoost: _b,
    style: _st,
    speed: _sp,
    useSpeakerBoost: _u,
    pace: _p,
    ...bare
  } = good;
  const parsed = parseVoiceForm(bare, 'create');
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(settingsOf(parsed.value), NEUTRAL_SETTINGS);
});

test('refuses stability, similarity or style outside 0–1', () => {
  for (const field of ['stability', 'similarityBoost', 'style'] as const) {
    const parsed = parseVoiceForm({ ...good, [field]: 1.5 }, 'create');
    assert.equal(parsed.ok, false);
    if (!parsed.ok) assert.ok(parsed.errors[field]);
  }
});

test('the patch carries any changed ElevenLabs setting', () => {
  const before: AdminVoice = {
    ...good,
    gender: 'female',
    isDefault: false,
    voiceSettings: { ...NEUTRAL_SETTINGS },
    previewPath: null,
    updatedBy: null,
    updatedAt: null,
  };
  const { key: _key, ...input } = good;
  const neutralInput = { ...input, gender: 'female' as const, ...NEUTRAL_SETTINGS };
  assert.deepEqual(voicePatch(before, neutralInput), {});
  assert.deepEqual(
    voicePatch(before, { ...neutralInput, stability: 0.7, useSpeakerBoost: false }),
    {
      voiceSettings: { stability: 0.7, useSpeakerBoost: false },
    },
  );
});

test('isNeutral is true only on ElevenLabs’ defaults with no slow-down', () => {
  assert.equal(isNeutral(NEUTRAL_SETTINGS), true);
  const { pace: _pace, ...noPace } = NEUTRAL_SETTINGS;
  assert.equal(isNeutral(noPace), true);
  assert.equal(isNeutral({ ...NEUTRAL_SETTINGS, speed: 0.9 }), false);
  assert.equal(isNeutral({ ...NEUTRAL_SETTINGS, pace: 0.85 }), false);
});

test('every setting explains what it changes and what up and down do', () => {
  for (const help of Object.values(SETTING_HELP)) {
    assert.ok(help.what.length > 10 && help.higher.length > 5 && help.lower.length > 5);
    assert.ok(help.min < help.max);
  }
});

test('one line says who speaks and who backs up', () => {
  const v = (id: Vendor, live: boolean) => ({ id, live }) as VendorStatus;
  assert.equal(
    voiceOrder([v('elevenlabs', true), v('inworld', true)]),
    'Inworld → ElevenLabs → OpenAI',
  );
  assert.equal(voiceOrder([v('inworld', false), v('elevenlabs', true)]), 'ElevenLabs → OpenAI');
  assert.equal(voiceOrder([v('inworld', false), v('elevenlabs', false)]), 'OpenAI only');
});

const ashley = {
  name: 'Ashley',
  gender: 'female',
  providerVoiceId: 'Ashley',
  deliveryMode: 'STABLE',
  speed: '1.4',
  pace: '1',
};

test('an Inworld voice has Inworld settings and accepts its short ids', () => {
  const parsed = parseVoiceForm(ashley, 'edit', 'inworld');
  assert.ok(parsed.ok);
  assert.deepEqual(settingsOf(parsed.value, 'inworld'), {
    deliveryMode: 'STABLE',
    speed: 1.4,
    pace: 1,
  });
  const loud = parseVoiceForm({ ...ashley, deliveryMode: 'LOUD' }, 'edit', 'inworld');
  assert.ok(!loud.ok && loud.errors.deliveryMode);
});

test('an Inworld voice with no speed set speaks at 0.9, an ElevenLabs one at 1', () => {
  const { speed: _speed, ...noSpeed } = ashley;
  const inworld = parseVoiceForm(noSpeed, 'edit', 'inworld');
  assert.ok(inworld.ok && inworld.value.speed === 0.9);
  assert.equal(defaultNumber('speed', 'inworld'), 0.9);
  assert.equal(defaultNumber('speed', 'elevenlabs'), 1);
});

test('ElevenLabs still refuses a short id and a 1.4 speed', () => {
  const parsed = parseVoiceForm(ashley, 'edit', 'elevenlabs');
  assert.ok(!parsed.ok && parsed.errors.providerVoiceId && parsed.errors.speed);
});

test('an Inworld patch never carries an ElevenLabs setting', () => {
  const parsed = parseVoiceForm(ashley, 'edit', 'inworld');
  assert.ok(parsed.ok);
  const before: AdminVoice = {
    ...parsed.value,
    key: 'ashley',
    provider: 'inworld',
    premium: false,
    isDefault: false,
    voiceSettings: { deliveryMode: 'BALANCED', speed: 0.9, pace: 1 },
    previewPath: null,
    updatedBy: null,
    updatedAt: null,
  };
  assert.deepEqual(voicePatch(before, parsed.value), {
    voiceSettings: { deliveryMode: 'STABLE', speed: 1.4 },
  });
  assert.equal(isNeutral(before.voiceSettings, 'inworld'), true);
  assert.equal(isNeutral({ deliveryMode: 'CREATIVE', speed: 1 }, 'inworld'), false);
});

test('the Inworld library filters by words, gender and language', () => {
  const voice = (name: string, gender: string, language: string, description: string) => ({
    voiceId: name,
    name,
    description,
    gender,
    language,
    tags: ['calm'],
  });
  const all = [
    voice('Ashley', 'female', 'en-US', 'A warm voice'),
    voice('Dennis', 'male', 'en-US', 'A warm, deep voice'),
    voice('Riya', 'female', 'hi-IN', 'Bright'),
  ];
  const names = (filter: Partial<Parameters<typeof filterLibrary>[1]>) =>
    filterLibrary(all, { search: '', gender: '', language: '', ...filter }).map((v) => v.name);
  assert.deepEqual(names({}), ['Ashley', 'Dennis', 'Riya']);
  assert.deepEqual(names({ search: 'calm WARM' }), ['Ashley', 'Dennis']);
  assert.deepEqual(names({ gender: 'female', language: 'hi-IN' }), ['Riya']);
});
