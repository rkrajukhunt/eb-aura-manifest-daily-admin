'use server';

import { revalidatePath } from 'next/cache';

import { AdminApiError, setAmbientMusicVolume, updateBed } from '@/lib/admin-api';
import { adminIdentity, requireAdmin } from '@/lib/auth';
import { cleanList, DAY_PARTS, isBedKey, TONES, type AdminBed } from '@/lib/music';

/**
 * Server Functions for the Music page. Each checks the admin session, then
 * calls the backend's admin API, which re-checks every rule. New moments use
 * the change within about 30 seconds; moments already made keep their music.
 */

export type MusicResult =
  { ok: true; message: string; bed: AdminBed } | { ok: false; message: string };

const LIVE_SOON = 'New moments use this within about 30 seconds.';

async function actor(): Promise<string> {
  return ((await adminIdentity()) ?? 'unknown admin').slice(0, 80);
}

function failure(error: unknown): MusicResult {
  if (error instanceof AdminApiError) return { ok: false, message: error.message };
  console.error('[admin/music] unexpected error:', (error as Error).message);
  return { ok: false, message: 'Something went wrong. Check the server log.' };
}

export async function setBedActiveAction(key: string, active: boolean): Promise<MusicResult> {
  await requireAdmin();
  if (!isBedKey(key) || typeof active !== 'boolean')
    return { ok: false, message: 'Reload the page.' };
  try {
    const bed = await updateBed(key, { active, actor: await actor() });
    revalidatePath('/music');
    return {
      ok: true,
      message: active
        ? `${bed.name} is on: new moments can use it. ${LIVE_SOON}`
        : `${bed.name} is off: new moments won't use it. ${LIVE_SOON}`,
      bed,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function setBedFitAction(
  key: string,
  dayParts: unknown,
  tones: unknown,
): Promise<MusicResult> {
  await requireAdmin();
  if (!isBedKey(key)) return { ok: false, message: 'Reload the page.' };
  const parts = cleanList(dayParts, DAY_PARTS);
  const moods = cleanList(tones, TONES);
  if (!parts) return { ok: false, message: 'Pick at least one time of day.' };
  if (!moods) return { ok: false, message: 'Pick at least one mood.' };
  try {
    const bed = await updateBed(key, { dayParts: parts, tones: moods, actor: await actor() });
    revalidatePath('/music');
    return { ok: true, message: `Saved when ${bed.name} plays. ${LIVE_SOON}`, bed };
  } catch (error) {
    return failure(error);
  }
}

/** How loud the music is under the voice, in percent. New moments only. */
export async function setMusicVolumeAction(
  volume: number,
): Promise<{ ok: true; message: string; volume: number } | { ok: false; message: string }> {
  await requireAdmin();
  if (!Number.isInteger(volume) || volume < 5 || volume > 100) {
    return { ok: false, message: 'Pick a whole number from 5 to 100.' };
  }
  try {
    const saved = await setAmbientMusicVolume(volume, await actor());
    revalidatePath('/music');
    return {
      ok: true,
      message: `Music level set to ${saved.volume}%. New moments use it now; moments already made keep their mix.`,
      volume: saved.volume,
    };
  } catch (error) {
    const result = failure(error);
    return { ok: false, message: result.ok ? 'Saved.' : result.message };
  }
}
