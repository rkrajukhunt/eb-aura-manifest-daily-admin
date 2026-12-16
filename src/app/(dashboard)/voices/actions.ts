'use server';

import { revalidatePath } from 'next/cache';

import {
  AdminApiError,
  createVoice,
  listVoices,
  makeDefaultVoice,
  regenerateVoicePreview,
  updateVoice,
} from '@/lib/admin-api';
import { adminIdentity, requireAdmin } from '@/lib/auth';
import {
  KEY_PATTERN,
  parseVoiceForm,
  settingsOf,
  voicePatch,
  type AdminVoice,
  type VoiceField,
  type VoiceFormValues,
} from '@/lib/voices';

/**
 * Server Functions for the Voices page. Each checks the admin session, then
 * calls the backend's admin API, which re-checks every rule. Nothing here
 * writes to the database directly. The change is credited to the signed-in
 * admin. The app picks changes up within about 30 seconds.
 */

export interface VoiceActionResult {
  ok: boolean;
  message: string;
  errors: Partial<Record<VoiceField, string>>;
  voice?: AdminVoice;
}

const fail = (message: string, errors: VoiceActionResult['errors'] = {}): VoiceActionResult => ({
  ok: false,
  message,
  errors,
});

function failure(error: unknown): VoiceActionResult {
  if (error instanceof AdminApiError) return fail(error.message);
  console.error('[admin/voices] unexpected error:', (error as Error).message);
  return fail('Something went wrong. Check the server log.');
}

async function actor(): Promise<string> {
  return ((await adminIdentity()) ?? 'unknown admin').slice(0, 80);
}

const LIVE_SOON = 'Users see it within about 30 seconds.';

export async function createVoiceAction(values: VoiceFormValues): Promise<VoiceActionResult> {
  await requireAdmin();
  const parsed = parseVoiceForm(values, 'create');
  if (!parsed.ok) return fail('Fix the highlighted fields and save again.', parsed.errors);
  const {
    stability: _stability,
    similarityBoost: _similarityBoost,
    style: _style,
    speed: _speed,
    useSpeakerBoost: _useSpeakerBoost,
    pace: _pace,
    ...rest
  } = parsed.value;
  try {
    const voice = await createVoice({
      ...rest,
      voiceSettings: settingsOf(parsed.value),
      actor: await actor(),
    });
    revalidatePath('/voices');
    return {
      ok: true,
      message: `Added ${voice.name}. ElevenLabs spoke the preview, so it works on our plan. ${voice.active ? LIVE_SOON : 'It is off until you turn it on.'}`,
      errors: {},
      voice,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function updateVoiceAction(
  key: string,
  values: VoiceFormValues,
): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key)) return fail('Unknown voice. Reload the page.');
  const parsed = parseVoiceForm(values, 'edit');
  if (!parsed.ok) return fail('Fix the highlighted fields and save again.', parsed.errors);
  try {
    const before = (await listVoices()).voices.find((v) => v.key === key);
    if (!before) return fail('That voice no longer exists. Reload the page.');
    const patch = voicePatch(before, parsed.value);
    if (Object.keys(patch).length === 0)
      return { ok: true, message: 'Nothing changed.', errors: {} };
    const voice = await updateVoice(key, { ...patch, actor: await actor() });
    revalidatePath('/voices');
    return { ok: true, message: `Saved ${voice.name}. ${LIVE_SOON}`, errors: {}, voice };
  } catch (error) {
    return failure(error);
  }
}

/** The on/off and premium switches in the table. */
export async function toggleVoiceAction(
  key: string,
  field: 'active' | 'premium',
  value: boolean,
): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key) || typeof value !== 'boolean') return fail('Reload the page.');
  try {
    const voice = await updateVoice(key, { [field]: value, actor: await actor() });
    revalidatePath('/voices');
    const what =
      field === 'active'
        ? value
          ? 'is on: users can pick it'
          : 'is off: anyone who picked it hears the default voice'
        : value
          ? 'is premium-only'
          : 'is free for everyone';
    return { ok: true, message: `${voice.name} ${what}. ${LIVE_SOON}`, errors: {}, voice };
  } catch (error) {
    return failure(error);
  }
}

export async function regeneratePreviewAction(key: string): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key)) return fail('Reload the page.');
  try {
    const voice = await regenerateVoicePreview(key, await actor());
    revalidatePath('/voices');
    return { ok: true, message: `New preview for ${voice.name}.`, errors: {}, voice };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Makes a voice the default: everyone who has not chosen a voice hears it in
 * their next moments. Users who chose a voice keep theirs.
 */
export async function makeDefaultVoiceAction(key: string): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key)) return fail('Reload the page.');
  try {
    const voice = await makeDefaultVoice(key, await actor());
    revalidatePath('/voices');
    return {
      ok: true,
      message: `${voice.name} is now the default voice: everyone who hasn’t picked a voice hears it in new moments. ${LIVE_SOON}`,
      errors: {},
      voice,
    };
  } catch (error) {
    return failure(error);
  }
}

/** Puts a voice back on ElevenLabs' own settings (speed 1, no slow-down). Re-speaks the preview. */
export async function resetVoiceSettingsAction(key: string): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key)) return fail('Reload the page.');
  try {
    const voice = await updateVoice(key, { voiceSettings: null, actor: await actor() });
    revalidatePath('/voices');
    return {
      ok: true,
      message: `${voice.name} is back on ElevenLabs’ own settings. ${LIVE_SOON}`,
      errors: {},
      voice,
    };
  } catch (error) {
    return failure(error);
  }
}
