import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  describeChange,
  optionalSwitchColumns,
  parseSwitchesForm,
  pendingConfirms,
  SWITCH_MESSAGE_MAX,
} from './switches.ts';

function form(values: Record<string, string>) {
  return { get: (name: string) => values[name] ?? null };
}

const BASE = { updatedBy: 'Mehul', revision: '2026-11-30 10:00:00+00' };

describe('parseSwitchesForm (#28 item 9)', () => {
  it('reads checkboxes as on only when sent, and blank messages as null', () => {
    const parsed = parseSwitchesForm(
      form({ ...BASE, maintenanceEnabled: 'on', maintenanceMessage: '  ' }),
    );
    assert.deepEqual(parsed, {
      ok: true,
      value: {
        maintenanceEnabled: true,
        maintenanceMessage: null,
        ambientMusicEnabled: false,
        generationPaused: false,
        generationPausedMessage: null,
        ownVoiceEnabled: false,
        razorpayUcbEnabled: false,
        updatedBy: 'Mehul',
        revision: '2026-11-30 10:00:00+00',
      },
    });
  });

  it('trims messages', () => {
    const parsed = parseSwitchesForm(
      form({
        ...BASE,
        ambientMusicEnabled: 'on',
        generationPaused: 'on',
        generationPausedMessage: '  Back at 6  ',
      }),
    );
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.value.generationPausedMessage, 'Back at 6');
      assert.equal(parsed.value.generationPaused, true);
    }
  });

  it('refuses an over-long message and a missing name', () => {
    const parsed = parseSwitchesForm(
      form({
        revision: 'r',
        maintenanceMessage: 'x'.repeat(SWITCH_MESSAGE_MAX + 1),
      }),
    );
    assert.equal(parsed.ok, false);
    if (!parsed.ok) {
      assert.ok(parsed.errors.maintenanceMessage);
      assert.ok(parsed.errors.updatedBy);
    }
  });

  it('reads the own-voice switch like the other checkboxes', () => {
    const on = parseSwitchesForm(form({ ...BASE, ownVoiceEnabled: 'true' }));
    const off = parseSwitchesForm(form({ ...BASE, ownVoiceEnabled: 'false' }));
    assert.equal(on.ok && on.value.ownVoiceEnabled, true);
    assert.equal(off.ok && off.value.ownVoiceEnabled, false);
  });

  it('keeps the Razorpay switch off unless it was sent', () => {
    const off = parseSwitchesForm(form({ ...BASE }));
    const on = parseSwitchesForm(form({ ...BASE, razorpayUcbEnabled: 'on' }));
    assert.equal(off.ok && off.value.razorpayUcbEnabled, false);
    assert.equal(on.ok && on.value.razorpayUcbEnabled, true);
  });

  it('needs the revision it was loaded with', () => {
    const parsed = parseSwitchesForm(form({ updatedBy: 'Mehul' }));
    assert.equal(parsed.ok, false);
    if (!parsed.ok) assert.ok(parsed.errors.revision);
  });
});

describe('describeChange', () => {
  it('logs the Razorpay switch', () => {
    assert.deepEqual(describeChange({ razorpay_ucb: false }, { razorpay_ucb: true }), [
      'Razorpay in India (Android) on',
    ]);
    assert.deepEqual(describeChange({ razorpay_ucb: true }, { razorpay_ucb: false }), [
      'Razorpay in India (Android) off',
    ]);
  });

  it('says what was turned on or off, and what was edited', () => {
    const before = {
      maintenance_enabled: false,
      ambient_music_enabled: true,
      generation_paused: false,
      tts_provider: null,
      maintenance_message: null,
      generation_paused_message: null,
    };
    const after = {
      ...before,
      maintenance_enabled: true,
      ambient_music_enabled: false,
      tts_provider: 'openai',
      generation_paused_message: 'Back soon',
    };
    assert.deepEqual(describeChange(before, after), [
      'Maintenance banner on',
      'Ambient music off',
      'Voice: OpenAI',
      'Pause message edited',
    ]);
  });

  it('logs the own-voice switch, and stays quiet for entries from before it existed', () => {
    assert.deepEqual(describeChange({ own_voice_enabled: true }, { own_voice_enabled: false }), [
      'Own voice off',
    ]);
    assert.deepEqual(describeChange({ own_voice_enabled: false }, { own_voice_enabled: true }), [
      'Own voice on',
    ]);
    assert.deepEqual(
      describeChange({ ambient_music_enabled: true }, { ambient_music_enabled: true }),
      [],
    );
  });

  it('logs the voice vendor switches', () => {
    assert.deepEqual(
      describeChange(
        { inworld_enabled: false, elevenlabs_enabled: true },
        { inworld_enabled: true, elevenlabs_enabled: false },
      ),
      ['Inworld voices on', 'ElevenLabs voices off'],
    );
  });

  it('says nothing for no change', () => {
    assert.deepEqual(describeChange({ generation_paused: true }, { generation_paused: true }), []);
  });
});

describe('pendingConfirms', () => {
  const off = { generationPaused: false, razorpayUcbEnabled: false };
  it('asks for both, pause first, when one save does both', () => {
    assert.deepEqual(pendingConfirms({ generationPaused: true, razorpayUcbEnabled: true }, off), [
      'pause',
      'razorpay',
    ]);
  });
  it('asks only for what turns on, never for turning off', () => {
    assert.deepEqual(pendingConfirms({ generationPaused: false, razorpayUcbEnabled: true }, off), [
      'razorpay',
    ]);
    assert.deepEqual(
      pendingConfirms(off, { generationPaused: true, razorpayUcbEnabled: true }),
      [],
    );
  });
});

describe('optionalSwitchColumns parameter numbering', () => {
  const input = { ownVoiceEnabled: true, razorpayUcbEnabled: false };
  it('numbers from $8 across every column-presence combination', () => {
    assert.deepEqual(optionalSwitchColumns(input, { ownVoice: false, razorpay: false }), {
      set: '',
      params: [],
    });
    assert.deepEqual(optionalSwitchColumns(input, { ownVoice: true, razorpay: false }), {
      set: ', own_voice_enabled = $8',
      params: [true],
    });
    assert.deepEqual(optionalSwitchColumns(input, { ownVoice: false, razorpay: true }), {
      set: ', razorpay_ucb = $8',
      params: [false],
    });
    assert.deepEqual(optionalSwitchColumns(input, { ownVoice: true, razorpay: true }), {
      set: ', own_voice_enabled = $8, razorpay_ucb = $9',
      params: [true, false],
    });
  });
});
