import 'server-only';

import { adminApiConfig } from './env';
import type {
  CandidateFilter,
  CandidateList,
  ExecuteResult,
  Preview,
  PurgeMode,
  PurgeOptions,
} from './test-users';
import type { AudienceCount, cleanDraft, MessageAudience, SendProgress } from './messages';
import type { AdminBed } from './music';
import type { RefundQuotes } from './refunds';
import type { ReplyResult, TicketStatus } from './support';
import type { AdminVoice, InworldLibraryVoice, Vendor, VendorStatus } from './voices';
import type { AdminCollection, AdminTrack, UploadType } from './library';

/**
 * The dashboard's client for the backend's admin API (#62).
 *
 * Server-only: ADMIN_API_SECRET is attached here and never reaches a browser.
 * The dashboard's own database connection stays read-only — every change to
 * test users happens in the backend, which re-checks every safety rule.
 */

/** Long enough for one 5-user chunk, even with slow RevenueCat lookups. */
const TIMEOUT_MS = 120_000;
/** For a quick read: a request lost on the way is asked again instead of waited for. */
const QUICK_TIMEOUT_MS = 8_000;

export class AdminApiError extends Error {
  readonly status: number;
  readonly reason: string | null;

  // No parameter properties: `node --test` strips types and cannot run them.
  constructor(message: string, status: number, reason: string | null) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.reason = reason;
  }
}

export type AdminApiState = { ok: true } | { ok: false; problems: string[]; unset: boolean };

/** Whether the page can talk to the backend at all, for its setup notice. */
export function adminApiState(): AdminApiState {
  const config = adminApiConfig();
  if (!config.ok) return { ok: false, problems: config.problems, unset: false };
  if (!config.value.ADMIN_API_URL || !config.value.ADMIN_API_SECRET) {
    return { ok: false, problems: [], unset: true };
  }
  return { ok: true };
}

/** The backend's host (never the secret), so the page can say which backend it tried. */
export function adminApiHost(): string | null {
  const config = adminApiConfig();
  if (!config.ok || !config.value.ADMIN_API_URL) return null;
  try {
    return new URL(config.value.ADMIN_API_URL).host;
  } catch {
    return null;
  }
}

async function call<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  timeoutMs = TIMEOUT_MS,
): Promise<T> {
  const config = adminApiConfig();
  if (!config.ok || !config.value.ADMIN_API_URL || !config.value.ADMIN_API_SECRET) {
    throw new AdminApiError('The admin API is not configured.', 0, 'not_configured');
  }

  const url = new URL(`/v1/admin/${path}`, config.value.ADMIN_API_URL);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${config.value.ADMIN_API_SECRET}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    // Host only in the log — never the secret or the full request.
    console.error(`[admin/api] ${method} ${url.pathname} unreachable:`, (error as Error).name);
    throw new AdminApiError('The backend could not be reached. Try again.', 0, 'unreachable');
  }

  // 204 No Content (a delete): nothing to read.
  if (res.status === 204) return undefined as T;
  const payload = (await res.json().catch(() => null)) as
    (T & { error?: { message?: string; details?: { reason?: string } } }) | null;
  if (!res.ok) {
    const reason = payload?.error?.details?.reason ?? null;
    const message =
      res.status === 401
        ? 'The backend refused the admin credentials. Check ADMIN_API_SECRET matches on both sides.'
        : res.status === 429
          ? 'Too many requests. Wait a minute and try again.'
          : (res.status === 400 || res.status === 403 || res.status === 404) &&
              payload?.error?.message
            ? payload.error.message
            : 'The backend could not do this. Check the backend log.';
    console.error(
      `[admin/api] ${method} ${url.pathname} → ${res.status}${reason ? ` (${reason})` : ''}`,
    );
    throw new AdminApiError(message, res.status, reason);
  }
  if (payload === null)
    throw new AdminApiError('The backend sent an empty reply.', res.status, null);
  return payload;
}

export function listTestUsers(
  filter: CandidateFilter,
  limit: number,
  offset: number,
): Promise<CandidateList> {
  const query = new URLSearchParams({ filter, limit: String(limit), offset: String(offset) });
  return call('GET', `sandbox-users?${query}`);
}

export function previewTestUsers(
  mode: PurgeMode,
  userIds: string[],
  options: PurgeOptions,
): Promise<Preview> {
  return call('POST', 'sandbox-users/preview', { mode, userIds, options });
}

export function executeTestUsers(input: {
  token: string;
  confirm: string;
  actor: string;
  userIds: string[];
  actionId?: string;
}): Promise<ExecuteResult> {
  return call('POST', 'sandbox-users/execute', input);
}

export function markInternal(input: {
  userId: string;
  note?: string;
  actor: string;
}): Promise<{ actionId: string; outcome: 'marked' | 'already_internal' }> {
  return call('POST', 'internal-accounts', input);
}

/** What each payment of a user is still worth (read-only; nothing is refunded). */
export function getRefundQuotes(userId: string): Promise<RefundQuotes> {
  return call('GET', `users/${encodeURIComponent(userId)}/refund-quotes`);
}

/** Every voice, on or off, and each vendor's state (absent from an older backend). */
export function listVoices(): Promise<{ voices: AdminVoice[]; vendors?: VendorStatus[] }> {
  return call('GET', 'voices');
}

/** Turns Inworld or ElevenLabs on or off for new moments. */
export function setVendorEnabled(
  vendor: Vendor,
  enabled: boolean,
  actor: string,
): Promise<VendorStatus> {
  return call('PATCH', `voices/vendors/${vendor}`, { enabled, actor });
}

/** Every voice Inworld offers. */
export function inworldLibrary(): Promise<{ voices: InworldLibraryVoice[] }> {
  return call('GET', 'voices/inworld/library');
}

/** Inworld's own sample of one voice, free to play. */
export function inworldPreview(voiceId: string): Promise<{ audioBase64: string }> {
  return call('GET', `voices/inworld/library/${encodeURIComponent(voiceId)}/preview`);
}

/** The backend speaks the voice at its vendor before saving it, so this can take a few seconds. */
export function createVoice(input: Record<string, unknown>): Promise<AdminVoice> {
  return call('POST', 'voices', input);
}

export function updateVoice(key: string, patch: Record<string, unknown>): Promise<AdminVoice> {
  return call('PATCH', `voices/${encodeURIComponent(key)}`, patch);
}

export function regenerateVoicePreview(key: string, actor: string): Promise<AdminVoice> {
  return call('POST', `voices/${encodeURIComponent(key)}/preview`, { actor });
}

/**
 * Adds a voice from just its ID (or ElevenLabs link): the backend looks up the
 * name, gender and accent, speaks the preview (plan check), and saves it off.
 */
export function importVoice(source: string, vendor: Vendor, actor: string): Promise<AdminVoice> {
  // An older backend refuses the field, and ElevenLabs is the default anyway.
  const provider = vendor === 'elevenlabs' ? {} : { provider: vendor };
  return call('POST', 'voices/import', { source, ...provider, actor });
}

/** Deletes a voice for good. The backend refuses the default voice. */
export async function deleteVoice(key: string, actor: string): Promise<void> {
  await call<void>('DELETE', `voices/${encodeURIComponent(key)}`, { actor });
}

/** Makes this voice the default: the voice of everyone who has not chosen one. */
export function makeDefaultVoice(key: string, actor: string): Promise<AdminVoice> {
  return call('POST', `voices/${encodeURIComponent(key)}/default`, { actor });
}

/** The backend's base URL, for playing the public preview mp3s. Not secret. */
export function adminApiBaseUrl(): string | null {
  const config = adminApiConfig();
  return config.ok && config.value.ADMIN_API_URL ? config.value.ADMIN_API_URL : null;
}

/** Every background track, on or off (Music page). */
export function listBeds(): Promise<{ beds: AdminBed[] }> {
  return call('GET', 'ambient-beds');
}

export function updateBed(key: string, patch: Record<string, unknown>): Promise<AdminBed> {
  return call('PATCH', `ambient-beds/${encodeURIComponent(key)}`, patch);
}

/** How loud the music is under the voice, in percent (Music page). */
export interface AmbientMusicLevel {
  volume: number;
  defaultVolume: number;
  min: number;
  max: number;
}

export function getAmbientMusic(): Promise<AmbientMusicLevel> {
  return call('GET', 'ambient-music');
}

export function setAmbientMusicVolume(volume: number, actor: string): Promise<{ volume: number }> {
  return call('PUT', 'ambient-music/volume', { volume, actor });
}

/** What a "Sync now" wrote: rows per source, or null when that sync was already running. */
export interface AdsSyncResult {
  metaRows: number | null;
  revenueCatRows: number | null;
}

/** Pulls Meta Insights (28 days) and RevenueCat metrics (35 days) now (Ads page). */
export function syncAds(): Promise<AdsSyncResult> {
  return call('POST', 'ads/sync');
}

// ── Push messages (2027-01-01) ───────────────────────────────────────────────

/** How many were chosen and how many can receive a push. No ids means everyone. */
export function messageAudience(userIds?: string[]): Promise<AudienceCount> {
  return call('POST', 'messages/audience', userIds ? { userIds } : {}, QUICK_TIMEOUT_MS);
}

/** Saves a message and its recipients. Nothing is sent until `sendNextMessages`. */
export function createMessage(
  input: ReturnType<typeof cleanDraft> & {
    id: string;
    audience: MessageAudience;
    userIds?: string[];
    confirm?: string;
    actor: string;
  },
): Promise<{ id: string }> {
  return call('POST', 'messages', input);
}

/** Sends to the next 100 people waiting. */
export function sendNextMessages(id: string): Promise<SendProgress> {
  return call('POST', `messages/${encodeURIComponent(id)}/send`);
}

// ── Support tickets (2027-01-01) ─────────────────────────────────────────────

/** Saves the team's reply and tells the person with a push. */
export function replyToTicket(
  ticketId: string,
  reply: { id: string; actor: string; message: string; seenMessageId: string },
): Promise<ReplyResult> {
  return call('POST', `support/tickets/${encodeURIComponent(ticketId)}/messages`, reply);
}

export function setTicketStatus(
  ticketId: string,
  input: { status: TicketStatus; seenMessageId: string },
): Promise<{ ok: true }> {
  return call('POST', `support/tickets/${encodeURIComponent(ticketId)}/status`, input);
}

// ── Library (2026-12-04) ─────────────────────────────────────────────────────

/** Every collection with its tracks, drafts and archived included (Library page). */
export function listLibrary(): Promise<{ collections: AdminCollection[] }> {
  return call('GET', 'library');
}

export function createCollection(input: Record<string, unknown>): Promise<AdminCollection> {
  return call('POST', 'library/collections', input);
}

export function updateCollection(
  id: string,
  patch: Record<string, unknown>,
): Promise<AdminCollection> {
  return call('PATCH', `library/collections/${encodeURIComponent(id)}`, patch);
}

/**
 * The backend voices the script and mixes music under it (the
 * `bedKey` track, or the default music when omitted) before answering: allow
 * tens of seconds.
 */
export function addScriptTrack(
  collectionId: string,
  input: { title: string; script: string; voiceKey?: string; bedKey?: string; actor: string },
): Promise<AdminTrack> {
  return call(
    'POST',
    `library/collections/${encodeURIComponent(collectionId)}/tracks/script`,
    input,
  );
}

/** Makes the track and a one-time link the BROWSER uploads the file to. */
export function startTrackUpload(
  collectionId: string,
  input: { title: string; contentType: UploadType; actor: string },
): Promise<{ track: AdminTrack; uploadUrl: string }> {
  return call(
    'POST',
    `library/collections/${encodeURIComponent(collectionId)}/tracks/upload`,
    input,
  );
}

export function finishTrackUpload(
  trackId: string,
  input: { durationMs: number; actor: string },
): Promise<AdminTrack> {
  return call('POST', `library/tracks/${encodeURIComponent(trackId)}/upload-complete`, input);
}

export function revoiceTrack(trackId: string, actor: string): Promise<AdminTrack> {
  return call('POST', `library/tracks/${encodeURIComponent(trackId)}/voice`, { actor });
}

export function updateTrack(trackId: string, patch: Record<string, unknown>): Promise<AdminTrack> {
  return call('PATCH', `library/tracks/${encodeURIComponent(trackId)}`, patch);
}
