/**
 * Kill switches (#28 item 9): the admin form's parsing and labels. Pure so it
 * can be tested without a database; the read is in queries.ts and the write in
 * db.ts. Mirrors app-config.ts.
 */

export const SWITCH_MESSAGE_MAX = 280;
export const ACTOR_MAX = 80;

/** The old voice-provider dropdown (gone 2026-12-25, see the Voices page): old log lines only. */
const TTS_PROVIDER_LABELS: Record<string, string> = {
  elevenlabs: 'ElevenLabs',
  openai: 'OpenAI',
};

export interface AppSwitchesRow {
  maintenanceEnabled: boolean;
  maintenanceMessage: string | null;
  ambientMusicEnabled: boolean;
  generationPaused: boolean;
  generationPausedMessage: string | null;
  /** Own voice allowed (#28 item 9). Can only turn it off: OWN_VOICE_ENABLED must be on too. */
  ownVoiceEnabled: boolean;
  /** False before the backend's 20261201010000 migration: the switch can't be saved yet. */
  ownVoiceAvailable: boolean;
  /** Razorpay + Google's choice screen for Android in India. Default off. */
  razorpayUcbEnabled: boolean;
  /** False before the Razorpay migration (20261221120000): the switch can't be saved yet. */
  razorpayUcbAvailable: boolean;
  updatedBy: string | null;
  updatedAt: string;
  /** `updated_at::text`, for the optimistic save (like AppConfigRow.revision). */
  revision: string;
}

export interface AppSwitchesUpdate {
  maintenanceEnabled: boolean;
  maintenanceMessage: string | null;
  ambientMusicEnabled: boolean;
  generationPaused: boolean;
  generationPausedMessage: string | null;
  ownVoiceEnabled: boolean;
  razorpayUcbEnabled: boolean;
  updatedBy: string;
  revision: string;
}

export type SwitchField =
  'maintenanceMessage' | 'generationPausedMessage' | 'updatedBy' | 'revision';

export type ParsedSwitches =
  | { ok: true; value: AppSwitchesUpdate }
  | { ok: false; errors: Partial<Record<SwitchField, string>> };

/** Minimal shape of FormData this needs, so tests can pass a plain object. */
export interface FormLike {
  get(name: string): FormDataEntryValue | null;
}

function text(form: FormLike, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/** A checkbox is on when it was sent at all (browsers omit unchecked boxes). */
function checked(form: FormLike, name: string): boolean {
  const value = form.get(name);
  return value === 'on' || value === 'true' || value === '1';
}

export function parseSwitchesForm(form: FormLike): ParsedSwitches {
  const errors: Partial<Record<SwitchField, string>> = {};

  const maintenanceMessage = text(form, 'maintenanceMessage');
  if (maintenanceMessage.length > SWITCH_MESSAGE_MAX) {
    errors.maintenanceMessage = `Keep it to ${SWITCH_MESSAGE_MAX} characters.`;
  }
  const generationPausedMessage = text(form, 'generationPausedMessage');
  if (generationPausedMessage.length > SWITCH_MESSAGE_MAX) {
    errors.generationPausedMessage = `Keep it to ${SWITCH_MESSAGE_MAX} characters.`;
  }

  const updatedBy = text(form, 'updatedBy');
  if (!updatedBy) errors.updatedBy = 'Add your name, for the change log.';
  else if (updatedBy.length > ACTOR_MAX) errors.updatedBy = `Keep it to ${ACTOR_MAX} characters.`;

  const revision = text(form, 'revision');
  if (!revision) errors.revision = 'Reload the page and try again.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      maintenanceEnabled: checked(form, 'maintenanceEnabled'),
      maintenanceMessage: maintenanceMessage || null,
      ambientMusicEnabled: checked(form, 'ambientMusicEnabled'),
      generationPaused: checked(form, 'generationPaused'),
      generationPausedMessage: generationPausedMessage || null,
      ownVoiceEnabled: checked(form, 'ownVoiceEnabled'),
      razorpayUcbEnabled: checked(form, 'razorpayUcbEnabled'),
      updatedBy,
      revision,
    },
  };
}

/** What a change turned on or off, in words, for the change log. */
export function describeChange(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  const lines: string[] = [];
  const flip = (key: string, on: string, off: string) => {
    if (before[key] !== after[key]) lines.push(after[key] ? on : off);
  };
  flip('maintenance_enabled', 'Maintenance banner on', 'Maintenance banner off');
  flip('ambient_music_enabled', 'Ambient music on', 'Ambient music off');
  flip('generation_paused', 'New generation paused', 'New generation resumed');
  flip('own_voice_enabled', 'Own voice on', 'Own voice off');
  flip('inworld_enabled', 'Inworld voices on', 'Inworld voices off');
  flip('elevenlabs_enabled', 'ElevenLabs voices on', 'ElevenLabs voices off');
  flip('razorpay_ucb', 'Razorpay in India (Android) on', 'Razorpay in India (Android) off');
  if (before.tts_provider !== after.tts_provider) {
    const name = TTS_PROVIDER_LABELS[String(after.tts_provider)];
    lines.push(`Voice: ${name ?? 'Backend default (TTS_PROVIDER)'}`);
  }
  if (before.maintenance_message !== after.maintenance_message) {
    lines.push('Maintenance message edited');
  }
  if (before.generation_paused_message !== after.generation_paused_message) {
    lines.push('Pause message edited');
  }
  return lines;
}

/** Which confirm dialogs a save needs, in the order they are shown. */
export function pendingConfirms(
  next: { generationPaused: boolean; razorpayUcbEnabled: boolean },
  saved: { generationPaused: boolean; razorpayUcbEnabled: boolean },
): ('pause' | 'razorpay')[] {
  const list: ('pause' | 'razorpay')[] = [];
  if (next.generationPaused && !saved.generationPaused) list.push('pause');
  if (next.razorpayUcbEnabled && !saved.razorpayUcbEnabled) list.push('razorpay');
  return list;
}

/**
 * The optional columns of the switches update: each is written only when the
 * database has it. $1-$7 are fixed (revision is $7), so these start at $8.
 */
export function optionalSwitchColumns(
  input: { ownVoiceEnabled: boolean; razorpayUcbEnabled: boolean },
  has: { ownVoice: boolean; razorpay: boolean },
): { set: string; params: boolean[] } {
  const params: boolean[] = [];
  let set = '';
  if (has.ownVoice) {
    params.push(input.ownVoiceEnabled);
    set += `, own_voice_enabled = $${7 + params.length}`;
  }
  if (has.razorpay) {
    params.push(input.razorpayUcbEnabled);
    set += `, razorpay_ucb = $${7 + params.length}`;
  }
  return { set, params };
}
