'use server';

import { revalidatePath } from 'next/cache';

import {
  addScriptTrack,
  AdminApiError,
  createCollection,
  finishTrackUpload,
  revoiceTrack,
  startTrackUpload,
  updateCollection,
  updateTrack,
} from '@/lib/admin-api';
import { adminIdentity, requireAdmin } from '@/lib/auth';
import {
  isUploadType,
  isUuid,
  MAX_UPLOAD_BYTES,
  parseCollectionForm,
  parseScriptTrack,
  type CollectionField,
  type CollectionFormValues,
  type TrackField,
} from '@/lib/library';
import { isBedKey } from '@/lib/music';

/**
 * Server Functions for the Library page. Each checks the admin session, then
 * calls the backend's admin API, which re-checks every rule. Nothing here
 * writes to the database directly; every change is credited to the signed-in
 * admin. The app reads published collections live.
 */

export interface LibraryResult<F extends string = string> {
  ok: boolean;
  message: string;
  errors: Partial<Record<F, string>>;
}

const fail = <F extends string>(
  message: string,
  errors: Partial<Record<F, string>> = {},
): LibraryResult<F> => ({ ok: false, message, errors });
const done = (message: string): LibraryResult<never> => ({ ok: true, message, errors: {} });

function failure(error: unknown): LibraryResult<never> {
  if (error instanceof AdminApiError) return fail(error.message);
  console.error('[admin/library] unexpected error:', (error as Error).message);
  return fail('Something went wrong. Check the server log.');
}

async function actor(): Promise<string> {
  return ((await adminIdentity()) ?? 'unknown admin').slice(0, 80);
}

const RELOAD = 'Reload the page.';

export async function saveCollectionAction(
  id: string | null,
  values: CollectionFormValues,
): Promise<LibraryResult<CollectionField>> {
  await requireAdmin();
  if (id !== null && !isUuid(id)) return fail(RELOAD);
  const parsed = parseCollectionForm(values);
  if (!parsed.ok) return fail('Fix the highlighted fields and save again.', parsed.errors);
  try {
    const who = await actor();
    const c = id
      ? await updateCollection(id, { ...parsed.value, actor: who })
      : await createCollection({ ...parsed.value, actor: who });
    revalidatePath('/library');
    return done(id ? `Saved ${c.title}.` : `Made ${c.title}. Add tracks, then publish it.`);
  } catch (error) {
    return failure(error);
  }
}

export async function setCollectionFlagAction(
  id: string,
  flag: 'published' | 'isFree' | 'archived',
  on: boolean,
): Promise<LibraryResult> {
  await requireAdmin();
  if (!isUuid(id) || typeof on !== 'boolean') return fail(RELOAD);
  try {
    const c = await updateCollection(id, { [flag]: on, actor: await actor() });
    revalidatePath('/library');
    const message =
      flag === 'published'
        ? on
          ? `${c.title} is live in the app.`
          : `${c.title} is hidden from the app.`
        : flag === 'isFree'
          ? on
            ? `${c.title} now plays for everyone, free included.`
            : `${c.title} now plays for premium only.`
          : on
            ? `${c.title} is archived and hidden.`
            : `${c.title} is back (still a ${c.published ? 'live collection' : 'draft'}).`;
    return done(message);
  } catch (error) {
    return failure(error);
  }
}

export async function addScriptTrackAction(
  collectionId: string,
  title: string,
  script: string,
  voiceKey: string,
  /** The music under the voice; empty = the default music. */
  bedKey: string,
): Promise<LibraryResult<TrackField>> {
  await requireAdmin();
  if (!isUuid(collectionId)) return fail(RELOAD);
  const parsed = parseScriptTrack(title, script);
  if (!parsed.ok) return fail('Fix the highlighted fields and save again.', parsed.errors);
  if (bedKey !== '' && !isBedKey(bedKey)) {
    return fail('Pick the music again.', { bed: 'Pick a track from the list.' });
  }
  try {
    const track = await addScriptTrack(collectionId, {
      title: title.trim(),
      script: script.trim(),
      ...(voiceKey ? { voiceKey } : {}),
      ...(bedKey ? { bedKey } : {}),
      actor: await actor(),
    });
    revalidatePath('/library');
    return track.status === 'ready'
      ? done(`Voiced ${track.title}.`)
      : fail(track.error ?? 'Voicing failed. Try again from the track.');
  } catch (error) {
    return failure(error);
  }
}

/** Step 1 of an upload: the track row and the link the browser puts the file to. */
export async function startUploadAction(
  collectionId: string,
  title: string,
  contentType: string,
  sizeBytes: number,
): Promise<LibraryResult<TrackField> & { trackId?: string; uploadUrl?: string }> {
  await requireAdmin();
  if (!isUuid(collectionId)) return fail(RELOAD);
  const t = title.trim();
  if (!t || t.length > 80)
    return fail('Fix the title.', { title: 'A title of up to 80 characters.' });
  if (!isUploadType(contentType))
    return fail('Pick an audio file.', { file: 'MP3, M4A, AAC or WAV only.' });
  if (!(sizeBytes > 0 && sizeBytes <= MAX_UPLOAD_BYTES))
    return fail('That file is too big.', { file: '50 MB at most.' });
  try {
    const { track, uploadUrl } = await startTrackUpload(collectionId, {
      title: t,
      contentType,
      actor: await actor(),
    });
    return { ...done('Uploading…'), trackId: track.id, uploadUrl };
  } catch (error) {
    return failure(error);
  }
}

/** Step 2: the file is up; the backend checks it is there and makes it playable. */
export async function finishUploadAction(
  trackId: string,
  durationMs: number,
): Promise<LibraryResult> {
  await requireAdmin();
  if (!isUuid(trackId) || !Number.isFinite(durationMs)) return fail(RELOAD);
  try {
    const track = await finishTrackUpload(trackId, {
      durationMs: Math.round(durationMs),
      actor: await actor(),
    });
    revalidatePath('/library');
    return done(`Uploaded ${track.title}.`);
  } catch (error) {
    return failure(error);
  }
}

export async function revoiceTrackAction(trackId: string): Promise<LibraryResult> {
  await requireAdmin();
  if (!isUuid(trackId)) return fail(RELOAD);
  try {
    const track = await revoiceTrack(trackId, await actor());
    revalidatePath('/library');
    return track.error ? fail(track.error) : done(`Voiced ${track.title} again.`);
  } catch (error) {
    return failure(error);
  }
}

export async function setTrackArchivedAction(
  trackId: string,
  archived: boolean,
): Promise<LibraryResult> {
  await requireAdmin();
  if (!isUuid(trackId) || typeof archived !== 'boolean') return fail(RELOAD);
  try {
    const track = await updateTrack(trackId, { archived, actor: await actor() });
    revalidatePath('/library');
    return done(archived ? `${track.title} is hidden.` : `${track.title} is back.`);
  } catch (error) {
    return failure(error);
  }
}
