'use server';

import { revalidatePath } from 'next/cache';

import {
  AdminApiError,
  deleteVoice,
  importVoice,
  inworldLibrary,
  inworldPreview,
  listVoices,
  makeDefaultVoice,
  regenerateVoicePreview,
  setVendorEnabled,
  updateVoice,
} from '@/lib/admin-api';
import { adminIdentity, requireAdmin } from '@/lib/auth';
import {
  KEY_PATTERN,
  parseVoiceForm,
  VENDOR_NAMES,
  VENDORS,
  vendorOf,
  voicePatch,
  type AdminVoice,
  type InworldLibraryVoice,
  type Vendor,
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

/** Turns Inworld or ElevenLabs on or off for new moments. */
export async function setVendorEnabledAction(
  vendor: Vendor,
  enabled: boolean,
): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!VENDORS.includes(vendor) || typeof enabled !== 'boolean') return fail('Reload the page.');
  try {
    const status = await setVendorEnabled(vendor, enabled, await actor());
    revalidatePath('/voices');
    return {
      ok: true,
      message: `${status.name} is ${enabled ? 'on' : 'off'} for new moments.`,
      errors: {},
    };
  } catch (error) {
    return failure(error);
  }
}

/** Every voice Inworld offers, for the Add dialog. */
export async function inworldLibraryAction(): Promise<
  { ok: true; voices: InworldLibraryVoice[] } | { ok: false; message: string }
> {
  await requireAdmin();
  try {
    return { ok: true, voices: (await inworldLibrary()).voices };
  } catch (error) {
    return { ok: false, message: failure(error).message };
  }
}

/** One Inworld sample, as base64 mp3. */
export async function inworldPreviewAction(
  voiceId: string,
): Promise<{ ok: true; audioBase64: string } | { ok: false; message: string }> {
  await requireAdmin();
  if (typeof voiceId !== 'string' || !voiceId || voiceId.length > 100) {
    return { ok: false, message: 'Reload the page.' };
  }
  try {
    return { ok: true, audioBase64: (await inworldPreview(voiceId)).audioBase64 };
  } catch (error) {
    return { ok: false, message: failure(error).message };
  }
}

/**
 * Adds a voice from just its ID, or an ElevenLabs link (owner, 2026-12-18): the
 * backend fills in the details, speaks the preview, and saves it off.
 */
export async function importVoiceAction(
  source: string,
  vendor: Vendor = 'elevenlabs',
): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!VENDORS.includes(vendor)) return fail('Reload the page.');
  const text = typeof source === 'string' ? source.trim() : '';
  if (!text) return fail(`Paste an ${VENDOR_NAMES[vendor]} voice ID or link.`);
  if (text.length > 500) return fail('That is too long for a voice ID or link.');
  try {
    const voice = await importVoice(text, vendor, await actor());
    revalidatePath('/voices');
    return {
      ok: true,
      message: `Added ${voice.name}. ${VENDOR_NAMES[vendor]} spoke the preview, so it works on our plan. It is off: listen, then switch it on.`,
      errors: {},
      voice,
    };
  } catch (error) {
    return failure(error);
  }
}

/** Deletes a voice for good. Anyone who picked it hears the default voice. */
export async function deleteVoiceAction(key: string): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key)) return fail('Reload the page.');
  try {
    const before = (await listVoices()).voices.find((v) => v.key === key);
    await deleteVoice(key, await actor());
    revalidatePath('/voices');
    return {
      ok: true,
      message: `Deleted ${before?.name ?? key}. Anyone who picked it hears the default voice. ${LIVE_SOON}`,
      errors: {},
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
  try {
    const before = (await listVoices()).voices.find((v) => v.key === key);
    if (!before) return fail('That voice no longer exists. Reload the page.');
    const parsed = parseVoiceForm(values, 'edit', vendorOf(before));
    if (!parsed.ok) return fail('Fix the highlighted fields and save again.', parsed.errors);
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

/** The On switch in the table. Turning on a never-checked voice speaks its preview first. */
export async function toggleVoiceAction(key: string, value: boolean): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key) || typeof value !== 'boolean') return fail('Reload the page.');
  try {
    const voice = await updateVoice(key, { active: value, actor: await actor() });
    revalidatePath('/voices');
    const what = value
      ? 'is on: users can pick it'
      : 'is off: anyone who picked it hears the default voice';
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
 * Makes a voice its vendor's default: everyone who has not chosen a voice
 * hears it in their next moments, when that vendor speaks. Users who chose a voice keep theirs.
 */
export async function makeDefaultVoiceAction(key: string): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key)) return fail('Reload the page.');
  try {
    const voice = await makeDefaultVoice(key, await actor());
    revalidatePath('/voices');
    return {
      ok: true,
      message: `${voice.name} is now the default ${VENDOR_NAMES[vendorOf(voice)]} voice. ${LIVE_SOON}`,
      errors: {},
      voice,
    };
  } catch (error) {
    return failure(error);
  }
}

/** Puts a voice back on its vendor's own settings (speed 1, no slow-down). Re-speaks the preview. */
export async function resetVoiceSettingsAction(key: string): Promise<VoiceActionResult> {
  await requireAdmin();
  if (!KEY_PATTERN.test(key)) return fail('Reload the page.');
  try {
    const voice = await updateVoice(key, { voiceSettings: null, actor: await actor() });
    revalidatePath('/voices');
    return {
      ok: true,
      message: `${voice.name} is back on ${VENDOR_NAMES[vendorOf(voice)]}’s own settings. ${LIVE_SOON}`,
      errors: {},
      voice,
    };
  } catch (error) {
    return failure(error);
  }
}
