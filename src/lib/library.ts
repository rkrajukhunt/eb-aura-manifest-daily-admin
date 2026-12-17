/**
 * Library page (2026-12-04): collections the admin makes for EVERY user,
 * shown on the app's bookshelf above her own volumes. Pure types, labels and
 * form parsing, so it can be tested without the backend. The backend's
 * /v1/admin/library does the saving and re-checks every rule.
 */

export const SPINES = ['ember', 'gold', 'blush', 'olive', 'ink', 'sage'] as const;
export type Spine = (typeof SPINES)[number];

/** Swatches as the app paints them (light theme), for the picker and the table. */
export const SPINE_SWATCH: Record<Spine, { label: string; color: string }> = {
  ember: { label: 'Ember', color: '#E2682F' },
  gold: { label: 'Gold', color: '#E5A93C' },
  blush: { label: 'Blush', color: '#F6D3DF' },
  olive: { label: 'Olive', color: '#8A8265' },
  ink: { label: 'Ink', color: '#4A4536' },
  sage: { label: 'Sage', color: '#B9C4A8' },
};

export type TrackStatus = 'pending' | 'generating' | 'ready' | 'failed';

export const STATUS_LABELS: Record<TrackStatus, string> = {
  pending: 'Waiting',
  generating: 'Voicing…',
  ready: 'Ready',
  failed: 'Failed',
};

/** One track as GET /v1/admin/library returns it. */
export interface AdminTrack {
  id: string;
  collectionId: string;
  title: string;
  source: 'tts' | 'upload';
  script: string | null;
  voiceKey: string | null;
  /** The music mixed under a script track; null = the default music (or an upload). */
  bedKey: string | null;
  status: TrackStatus;
  error: string | null;
  durationMs: number | null;
  sortOrder: number;
  archived: boolean;
  /** Signed for an hour by the backend. */
  previewUrl: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

export interface AdminCollection {
  id: string;
  title: string;
  subtitle: string;
  spine: Spine;
  isFree: boolean;
  published: boolean;
  sortOrder: number;
  archived: boolean;
  tracks: AdminTrack[];
  updatedBy: string | null;
  updatedAt: string;
}

/** Audio the dashboard may upload, by MIME type. */
export const UPLOAD_TYPES = [
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
] as const;
export type UploadType = (typeof UPLOAD_TYPES)[number];

/** 50 MB: a long guided track at a generous bitrate. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export function isUploadType(value: unknown): value is UploadType {
  return typeof value === 'string' && (UPLOAD_TYPES as readonly string[]).includes(value);
}

export const isSpine = (value: unknown): value is Spine =>
  typeof value === 'string' && (SPINES as readonly string[]).includes(value);

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export type CollectionField = 'title' | 'subtitle' | 'spine' | 'sortOrder';

export interface CollectionFormValues {
  title: string;
  subtitle: string;
  spine: string;
  isFree: boolean;
  sortOrder: string;
}

export interface ParsedCollection {
  title: string;
  subtitle: string;
  spine: Spine;
  isFree: boolean;
  sortOrder: number;
}

export function parseCollectionForm(
  values: CollectionFormValues,
):
  | { ok: true; value: ParsedCollection }
  | { ok: false; errors: Partial<Record<CollectionField, string>> } {
  const errors: Partial<Record<CollectionField, string>> = {};
  const title = values.title.trim();
  const subtitle = values.subtitle.trim();
  const order = Number(values.sortOrder);
  if (!title) errors.title = 'Give the collection a name.';
  else if (title.length > 60) errors.title = '60 characters at most.';
  if (subtitle.length > 140) errors.subtitle = '140 characters at most.';
  if (!isSpine(values.spine)) errors.spine = 'Pick a colour.';
  if (!Number.isInteger(order) || order < 0 || order > 10_000)
    errors.sortOrder = 'A whole number from 0 to 10000.';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title,
      subtitle,
      spine: values.spine as Spine,
      isFree: values.isFree,
      sortOrder: order,
    },
  };
}

export type TrackField = 'title' | 'script' | 'file' | 'bed';

/** A script must be at least a sentence and fit one ElevenLabs request. */
export function parseScriptTrack(
  title: string,
  script: string,
): { ok: true } | { ok: false; errors: Partial<Record<TrackField, string>> } {
  const errors: Partial<Record<TrackField, string>> = {};
  const t = title.trim();
  const s = script.trim();
  if (!t) errors.title = 'Give the track a title.';
  else if (t.length > 80) errors.title = '80 characters at most.';
  if (s.length < 20) errors.script = 'Write at least a sentence (20 characters).';
  else if (s.length > 5000) errors.script = '5000 characters at most.';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true };
}

/** "1:05" from milliseconds; "—" when unknown. */
export function clock(ms: number | null): string {
  if (!ms) return '—';
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** What the collection looks like to users right now, in a few words. */
export function visibility(c: AdminCollection): string {
  if (c.archived) return 'Archived · hidden';
  const ready = c.tracks.filter((t) => t.status === 'ready' && !t.archived).length;
  if (!c.published) return `Draft · ${ready} ready`;
  return `${c.isFree ? 'Live for everyone' : 'Live for premium'} · ${ready} tracks`;
}
