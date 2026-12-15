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
  speed: number;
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

  const speed = Number(values.speed ?? DEFAULT_SPEED);
  if (!Number.isFinite(speed) || speed < 0.7 || speed > 1.2) {
    errors.speed = `Between 0.7 and 1.2 (${DEFAULT_SPEED} is ElevenLabs’ default).`;
  }

  const pace = Number(values.pace ?? DEFAULT_PACE);
  if (!Number.isFinite(pace) || pace < PACE_MIN || pace > PACE_MAX) {
    errors.pace = `Between ${PACE_MIN} and ${PACE_MAX} (1 is as spoken).`;
  }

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
    speed,
    pace,
  };
  return { ok: true, value: mode === 'create' ? { ...value, key } : value };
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
  if (before.voiceSettings.speed !== after.speed) settings.speed = after.speed;
  if ((before.voiceSettings.pace ?? DEFAULT_PACE) !== after.pace) settings.pace = after.pace;
  if (Object.keys(settings).length > 0) patch.voiceSettings = settings;
  return patch;
}
