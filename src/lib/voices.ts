/**
 * Voices page (2026-12-01): the voice catalog users pick from in the app.
 * Pure parsing and labels, so it can be tested without the backend. The
 * backend's /v1/admin/voices does the saving, and it re-checks every rule
 * (and speaks a new voice on ElevenLabs before accepting it).
 */

export const GENDERS = ['female', 'male', 'neutral'] as const;
export type VoiceGender = (typeof GENDERS)[number];

export const GENDER_LABELS: Record<VoiceGender, string> = {
  female: 'Female',
  male: 'Male',
  neutral: 'Neutral',
};

export interface VoiceSettings {
  stability: number;
  similarityBoost: number;
  style: number;
  speed: number;
  useSpeakerBoost: boolean;
  /**
   * Aura's own slow-down after ElevenLabs speaks (pitch kept): 1 = as spoken.
   * Absent from a backend older than 2026-12-07, which did not have it.
   */
  pace?: number;
}

/**
 * Pace bounds and the house defaults (backend PR #137, 2026-12-15): voices
 * speak with ElevenLabs' own defaults, speed 1, and play as spoken (pace 1,
 * no stretch). A voice can still set its own.
 */
export const PACE_MIN = 0.75;
export const PACE_MAX = 1;
export const DEFAULT_PACE = 1;
export const DEFAULT_SPEED = 1;

/** ElevenLabs' own defaults (GET /v1/voices/settings/default) plus pace 1: the voice as ElevenLabs gives it. */
export const NEUTRAL_SETTINGS: Required<VoiceSettings> = {
  stability: 0.5,
  similarityBoost: 0.75,
  style: 0,
  speed: DEFAULT_SPEED,
  useSpeakerBoost: true,
  pace: DEFAULT_PACE,
};

export type NumericSetting = 'stability' | 'similarityBoost' | 'style' | 'speed' | 'pace';

/** One voice setting as the edit form shows it, with what moving it does. */
export interface SettingHelp {
  label: string;
  min: number;
  max: number;
  step: number;
  /** What it changes, in one line. */
  what: string;
  higher: string;
  lower: string;
}

/**
 * Every number a voice can set, in plain words (owner, 2026-12-16: "mention
 * what exactly changes, and what changes when the number goes up or down").
 * The first four are ElevenLabs' own settings; pace is Aura's.
 */
export const SETTING_HELP: Record<NumericSetting, SettingHelp> = {
  stability: {
    label: 'Stability',
    min: 0,
    max: 1,
    step: 0.05,
    what: 'How much the voice’s tone and emotion change from sentence to sentence.',
    higher: 'Steadier and more even, the same calm tone every time. Too high sounds flat.',
    lower: 'More expressive and emotional, more ups and downs. Too low can sound shaky or odd.',
  },
  similarityBoost: {
    label: 'Similarity',
    min: 0,
    max: 1,
    step: 0.05,
    what: 'How closely the voice sticks to the original speaker’s recording.',
    higher:
      'Closer to the original speaker. Too high can copy noise or roughness from their recording.',
    lower: 'Looser and smoother, but sounds less like the original speaker.',
  },
  style: {
    label: 'Style',
    min: 0,
    max: 1,
    step: 0.05,
    what: 'How much the speaker’s personal style is exaggerated.',
    higher: 'More dramatic and theatrical. Takes longer to make and can be less steady.',
    lower: '0 is natural: the speaker as recorded. Best for calm moments.',
  },
  speed: {
    label: 'Speed',
    min: 0.7,
    max: 1.2,
    step: 0.05,
    what: 'How fast ElevenLabs speaks. Costs the same at any speed.',
    higher: 'Faster speech (up to 1.2).',
    lower: 'Slower speech (down to 0.7). Below about 0.9 it changes little.',
  },
  pace: {
    label: 'Pace (Aura)',
    min: PACE_MIN,
    max: PACE_MAX,
    step: 0.05,
    what: 'Aura slows the finished voice after ElevenLabs speaks it. The pitch stays the same.',
    higher: '1 is no slow-down: the voice exactly as ElevenLabs spoke it.',
    lower: `Slower, with longer pauses between words (down to ${PACE_MIN}, a quarter slower).`,
  },
};

export const SPEAKER_BOOST_HELP = {
  label: 'Speaker boost',
  what: 'Makes the voice sound more like the original speaker.',
  on: 'On (default): closer to the original speaker.',
  off: 'Off: a little less like the original, and slightly quicker to make.',
};

/** Whether a voice is on ElevenLabs' defaults (nothing of its own). */
export function isNeutral(settings: VoiceSettings): boolean {
  return (
    settings.stability === NEUTRAL_SETTINGS.stability &&
    settings.similarityBoost === NEUTRAL_SETTINGS.similarityBoost &&
    settings.style === NEUTRAL_SETTINGS.style &&
    settings.speed === NEUTRAL_SETTINGS.speed &&
    settings.useSpeakerBoost === NEUTRAL_SETTINGS.useSpeakerBoost &&
    (settings.pace ?? DEFAULT_PACE) === NEUTRAL_SETTINGS.pace
  );
}

/** One voice as GET /v1/admin/voices returns it. */
export interface AdminVoice {
  key: string;
  name: string;
  tagline: string;
  gender: VoiceGender;
  accent: string;
  premium: boolean;
  active: boolean;
  isDefault: boolean;
  sortOrder: number;
  providerVoiceId: string;
  voiceSettings: VoiceSettings;
  /** Backend path of the preview mp3 (public), or null when there is none. */
  previewPath: string | null;
  /**
   * ElevenLabs' own sample of the voice (absolute URL), sent when there is no
   * preview of ours yet, e.g. a voice added off. Free to play. Older backends
   * don't send it.
   */
  librarySampleUrl?: string | null;
  /** The voice's page on ElevenLabs. Older backends don't send it. */
  elevenLabsUrl?: string;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface VoiceInput {
  name: string;
  tagline: string;
  gender: VoiceGender;
  accent: string;
  premium: boolean;
  providerVoiceId: string;
  active: boolean;
  sortOrder: number;
  stability: number;
  similarityBoost: number;
  style: number;
  speed: number;
  useSpeakerBoost: boolean;
  pace: number;
}

export interface NewVoiceInput extends VoiceInput {
  key: string;
}

export type VoiceField = keyof NewVoiceInput;

export type ParsedVoice<T> =
  { ok: true; value: T } | { ok: false; errors: Partial<Record<VoiceField, string>> };

export const KEY_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;
export const PROVIDER_ID_PATTERN = /^[A-Za-z0-9]{8,64}$/;

/** "Sakshi – Warm Storyteller" → "sakshi-warm-storyteller", for the key field. */
export function suggestKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^[^a-z]+/, '')
    .slice(0, 32)
    .replace(/-+$/, '');
}

/** Minimal shape of the form values this needs. */
export type VoiceFormValues = Record<string, string | boolean | number | undefined>;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const bool = (v: unknown) => v === true || v === 'on' || v === 'true';

export function parseVoiceForm(values: VoiceFormValues, mode: 'create'): ParsedVoice<NewVoiceInput>;
export function parseVoiceForm(values: VoiceFormValues, mode: 'edit'): ParsedVoice<VoiceInput>;
export function parseVoiceForm(
  values: VoiceFormValues,
  mode: 'create' | 'edit',
): ParsedVoice<NewVoiceInput | VoiceInput> {
  const errors: Partial<Record<VoiceField, string>> = {};

  const key = str(values.key);
  if (mode === 'create') {
    if (!KEY_PATTERN.test(key)) {
      errors.key = 'Lowercase letters, digits and dashes, starting with a letter (2–32).';
    } else if (key === 'own') {
      errors.key = '“own” is reserved for the user’s own voice.';
    }
  }

  const name = str(values.name);
  if (!name) errors.name = 'Give the voice a name.';
  else if (name.length > 40) errors.name = 'Keep it to 40 characters.';

  const tagline = str(values.tagline);
  if (tagline.length > 80) errors.tagline = 'Keep it to 80 characters.';

  const accent = str(values.accent);
  if (accent.length > 40) errors.accent = 'Keep it to 40 characters.';

  const gender = str(values.gender);
  if (!(GENDERS as readonly string[]).includes(gender)) errors.gender = 'Pick one.';

  const providerVoiceId = str(values.providerVoiceId);
  if (!PROVIDER_ID_PATTERN.test(providerVoiceId)) {
    errors.providerVoiceId = 'Paste the Voice ID from ElevenLabs (letters and digits only).';
  }

  const sortOrder = Number(values.sortOrder ?? 100);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10_000) {
    errors.sortOrder = 'A whole number from 0 to 10000 (lower shows first).';
  }

  const numbers = {} as Record<NumericSetting, number>;
  for (const field of Object.keys(SETTING_HELP) as NumericSetting[]) {
    const help = SETTING_HELP[field];
    const raw = values[field];
    const value = raw === undefined || raw === '' ? NEUTRAL_SETTINGS[field] : Number(raw);
    if (!Number.isFinite(value) || value < help.min || value > help.max) {
      errors[field] =
        `Between ${help.min} and ${help.max} (${NEUTRAL_SETTINGS[field]} is ElevenLabs’ default).`;
    }
    numbers[field] = value;
  }
  const useSpeakerBoost =
    values.useSpeakerBoost === undefined ? NEUTRAL_SETTINGS.useSpeakerBoost : bool(values.useSpeakerBoost);

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const value: VoiceInput = {
    name,
    tagline,
    gender: gender as VoiceGender,
    accent,
    premium: bool(values.premium),
    providerVoiceId,
    active: bool(values.active),
    sortOrder,
    ...numbers,
    useSpeakerBoost,
  };
  return { ok: true, value: mode === 'create' ? { ...value, key } : value };
}

/** The settings a voice sends to the backend, from parsed form input. */
export function settingsOf(input: VoiceInput): Required<VoiceSettings> {
  return {
    stability: input.stability,
    similarityBoost: input.similarityBoost,
    style: input.style,
    speed: input.speed,
    useSpeakerBoost: input.useSpeakerBoost,
    pace: input.pace,
  };
}

/** Only what changed, for PATCH; settings travel as a partial object. */
export function voicePatch(before: AdminVoice, after: VoiceInput): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const fields = [
    'name',
    'tagline',
    'gender',
    'accent',
    'premium',
    'providerVoiceId',
    'active',
    'sortOrder',
  ] as const;
  for (const field of fields) {
    if (before[field] !== after[field]) patch[field] = after[field];
  }
  const settings: Partial<VoiceSettings> = {};
  const was = { ...NEUTRAL_SETTINGS, ...before.voiceSettings };
  for (const field of Object.keys(SETTING_HELP) as NumericSetting[]) {
    if (was[field] !== after[field]) settings[field] = after[field];
  }
  if (was.useSpeakerBoost !== after.useSpeakerBoost) settings.useSpeakerBoost = after.useSpeakerBoost;
  if (Object.keys(settings).length > 0) patch.voiceSettings = settings;
  return patch;
}
