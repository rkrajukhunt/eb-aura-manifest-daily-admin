/**
 * Voices page (2026-12-01): the voice catalog users pick from in the app.
 * Pure parsing and labels, so it can be tested without the backend. The
 * backend's /v1/admin/voices does the saving, and it re-checks every rule
 * (and speaks a new voice at its vendor before accepting it).
 */

/** The voice vendors, in the order new moments try them (backend, 2026-12-25). */
export const VENDORS = ['inworld', 'elevenlabs'] as const;
export type Vendor = (typeof VENDORS)[number];
export const VENDOR_NAMES: Record<Vendor, string> = {
  inworld: 'Inworld',
  elevenlabs: 'ElevenLabs',
};

/** One vendor as GET /v1/admin/voices returns it. */
export interface VendorStatus {
  id: Vendor;
  name: string;
  /** The server has a key for it. */
  configured: boolean;
  /** The admin's switch. */
  enabled: boolean;
  /** New moments really use it now. */
  live: boolean;
  defaultKey: string | null;
}

/** One voice in Inworld's own library. */
export interface InworldLibraryVoice {
  voiceId: string;
  name: string;
  description: string;
  gender: string | null;
  /** e.g. `en-US`, `hi-IN`. */
  language: string;
  tags: string[];
}

/** "Inworld → ElevenLabs → OpenAI": who speaks, then who backs up. */
export function voiceOrder(vendors: VendorStatus[]): string {
  const live = VENDORS.filter((id) => vendors.some((v) => v.id === id && v.live));
  return live.length
    ? [...live.map((id) => VENDOR_NAMES[id]), 'OpenAI'].join(' → ')
    : 'OpenAI only';
}

/** An older backend doesn't say whose voice it is: every voice was ElevenLabs'. */
export function vendorOf(voice: { provider?: Vendor }): Vendor {
  return voice.provider ?? 'elevenlabs';
}

/** Inworld voices matching the search words, a gender and a language ('' = any). */
export function filterLibrary(
  voices: InworldLibraryVoice[],
  filter: { search: string; gender: string; language: string },
): InworldLibraryVoice[] {
  const words = filter.search.toLowerCase().split(/\s+/).filter(Boolean);
  return voices.filter((v) => {
    if (filter.gender && v.gender?.toLowerCase() !== filter.gender) return false;
    if (filter.language && v.language !== filter.language) return false;
    const text = [v.name, v.description, ...v.tags].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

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

export const DELIVERY_MODES = ['STABLE', 'BALANCED', 'CREATIVE'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];
export const DELIVERY_LABELS: Record<DeliveryMode, string> = {
  STABLE: 'Stable',
  BALANCED: 'Balanced (default)',
  CREATIVE: 'Creative',
};
export const DELIVERY_HELP: Record<DeliveryMode, string> = {
  STABLE: 'The same calm tone every time.',
  BALANCED: 'Some emotion, still steady.',
  CREATIVE: 'The most emotion, and the least predictable.',
};

/** An Inworld voice's settings. */
export interface InworldSettings {
  deliveryMode: DeliveryMode;
  speed: number;
  pace?: number;
}
/** 0.9 is the speed the owner approved the first Inworld voices at (2026-12-25). Same as the backend's. */
export const NEUTRAL_INWORLD: Required<InworldSettings> = {
  deliveryMode: 'BALANCED',
  speed: 0.9,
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

/** The numbers each vendor's voices can set. */
export const VENDOR_SETTINGS: Record<Vendor, readonly NumericSetting[]> = {
  inworld: ['speed', 'pace'],
  elevenlabs: ['stability', 'similarityBoost', 'style', 'speed', 'pace'],
};

/** A setting's help with this vendor's own range and name. */
export function settingHelp(field: NumericSetting, vendor: Vendor): SettingHelp {
  const help = SETTING_HELP[field];
  if (vendor === 'elevenlabs') return help;
  if (field === 'speed') {
    return {
      ...help,
      min: 0.5,
      max: 1.5,
      what: 'How fast Inworld speaks. Costs the same at any speed.',
      higher: 'Faster speech (up to 1.5).',
      lower: 'Slower speech (down to 0.5).',
    };
  }
  const renamed = (text: string) => text.replaceAll('ElevenLabs', VENDOR_NAMES[vendor]);
  return {
    ...help,
    what: renamed(help.what),
    higher: renamed(help.higher),
    lower: renamed(help.lower),
  };
}

/** What a number is on this vendor's voices when nobody has set it. */
export function defaultNumber(field: NumericSetting, vendor: Vendor): number {
  const defaults = { ...NEUTRAL_SETTINGS, ...(vendor === 'inworld' ? NEUTRAL_INWORLD : {}) };
  return defaults[field];
}

/** Whether a voice is on its vendor's defaults (nothing of its own). */
export function isNeutral(
  settings: VoiceSettings | InworldSettings,
  vendor: Vendor = 'elevenlabs',
): boolean {
  const neutral: Record<string, unknown> =
    vendor === 'inworld' ? { ...NEUTRAL_INWORLD } : { ...NEUTRAL_SETTINGS };
  const all: Record<string, unknown> = { ...neutral, ...settings };
  return Object.keys(neutral).every((field) => all[field] === neutral[field]);
}

/** One voice as GET /v1/admin/voices returns it. */
export interface AdminVoice {
  /** Whose voice it is. Older backends don't send it (see vendorOf). */
  provider?: Vendor;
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
  voiceSettings: VoiceSettings | InworldSettings;
  /** Backend path of the preview mp3 (public), or null when there is none. */
  previewPath: string | null;
  /**
   * ElevenLabs' own sample of the voice (absolute URL), sent when there is no
   * preview of ours yet, e.g. a voice added off. Free to play. Older backends
   * don't send it.
   */
  librarySampleUrl?: string | null;
  /** The voice's page on ElevenLabs; null for an Inworld voice. Older backends don't send it. */
  elevenLabsUrl?: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface VoiceInput {
  name: string;
  tagline: string;
  gender: VoiceGender;
  accent: string;
  providerVoiceId: string;
  active: boolean;
  sortOrder: number;
  stability: number;
  similarityBoost: number;
  style: number;
  speed: number;
  useSpeakerBoost: boolean;
  pace: number;
  /** Inworld only. */
  deliveryMode: DeliveryMode;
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

export function parseVoiceForm(
  values: VoiceFormValues,
  mode: 'create',
  vendor?: Vendor,
): ParsedVoice<NewVoiceInput>;
export function parseVoiceForm(
  values: VoiceFormValues,
  mode: 'edit',
  vendor?: Vendor,
): ParsedVoice<VoiceInput>;
export function parseVoiceForm(
  values: VoiceFormValues,
  mode: 'create' | 'edit',
  vendor: Vendor = 'elevenlabs',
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
  if (vendor === 'inworld') {
    if (!providerVoiceId || providerVoiceId.length > 100) {
      errors.providerVoiceId = 'The Voice ID from Inworld, up to 100 characters.';
    }
  } else if (!PROVIDER_ID_PATTERN.test(providerVoiceId)) {
    errors.providerVoiceId = 'Paste the Voice ID from ElevenLabs (letters and digits only).';
  }

  const sortOrder = Number(values.sortOrder ?? 100);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10_000) {
    errors.sortOrder = 'A whole number from 0 to 10000 (lower shows first).';
  }

  // A setting the vendor doesn't have keeps its default and is never sent.
  const numbers: Record<NumericSetting, number> = {
    stability: NEUTRAL_SETTINGS.stability,
    similarityBoost: NEUTRAL_SETTINGS.similarityBoost,
    style: NEUTRAL_SETTINGS.style,
    speed: defaultNumber('speed', vendor),
    pace: defaultNumber('pace', vendor),
  };
  for (const field of VENDOR_SETTINGS[vendor]) {
    const help = settingHelp(field, vendor);
    const raw = values[field];
    const value = raw === undefined || raw === '' ? defaultNumber(field, vendor) : Number(raw);
    if (!Number.isFinite(value) || value < help.min || value > help.max) {
      errors[field] =
        `Between ${help.min} and ${help.max} (${defaultNumber(field, vendor)} is ${vendor === 'inworld' ? 'the' : 'ElevenLabs’'} default).`;
    }
    numbers[field] = value;
  }
  const useSpeakerBoost =
    values.useSpeakerBoost === undefined
      ? NEUTRAL_SETTINGS.useSpeakerBoost
      : bool(values.useSpeakerBoost);
  const deliveryMode = (str(values.deliveryMode) || NEUTRAL_INWORLD.deliveryMode) as DeliveryMode;
  if (vendor === 'inworld' && !DELIVERY_MODES.includes(deliveryMode)) {
    errors.deliveryMode = 'Pick one.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const value: VoiceInput = {
    name,
    tagline,
    gender: gender as VoiceGender,
    accent,
    providerVoiceId,
    active: bool(values.active),
    sortOrder,
    ...numbers,
    useSpeakerBoost,
    deliveryMode,
  };
  return { ok: true, value: mode === 'create' ? { ...value, key } : value };
}

/** The settings a voice sends to the backend, from parsed form input: only its vendor's. */
export function settingsOf(
  input: VoiceInput,
  vendor: Vendor = 'elevenlabs',
): VoiceSettings | InworldSettings {
  if (vendor === 'inworld') {
    return { deliveryMode: input.deliveryMode, speed: input.speed, pace: input.pace };
  }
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
    'providerVoiceId',
    'active',
    'sortOrder',
  ] as const;
  for (const field of fields) {
    if (before[field] !== after[field]) patch[field] = after[field];
  }
  const vendor = vendorOf(before);
  const was: Record<string, unknown> = {
    ...(vendor === 'inworld' ? NEUTRAL_INWORLD : NEUTRAL_SETTINGS),
    ...before.voiceSettings,
  };
  const changed = Object.entries(settingsOf(after, vendor)).filter(
    ([field, value]) => was[field] !== value,
  );
  if (changed.length > 0) patch.voiceSettings = Object.fromEntries(changed);
  return patch;
}
