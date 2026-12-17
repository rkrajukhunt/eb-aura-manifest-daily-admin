/**
 * Music page (2026-12-02): the background tracks mixed under spoken moments.
 * Pure types and labels, so they can be tested without the backend. The
 * backend's /v1/admin/ambient-beds does the saving and re-checks every rule.
 */

export const DAY_PARTS = ['morning', 'afternoon', 'evening', 'night'] as const;
export type DayPart = (typeof DAY_PARTS)[number];

export const TONES = ['bright', 'steady', 'tender'] as const;
export type Tone = (typeof TONES)[number];

export const DAY_PART_LABELS: Record<DayPart, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

/** The mood words people answered in onboarding, grouped the way the server groups them. */
export const TONE_LABELS: Record<Tone, { label: string; hint: string }> = {
  bright: { label: 'Good mood', hint: 'She said she feels good' },
  steady: { label: 'Okay', hint: 'Okay, or up and down' },
  tender: { label: 'Low', hint: 'Low, struggling, or a supportive moment' },
};

/** One track as GET /v1/admin/ambient-beds returns it. */
export interface AdminBed {
  key: string;
  name: string;
  description: string;
  kind: 'music' | 'sfx';
  active: boolean;
  dayParts: DayPart[];
  tones: Tone[];
  sortOrder: number;
  /** The backend ships an audio file for it; without one it can't be turned on. */
  hasFile: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

export const KIND_LABELS: Record<AdminBed['kind'], string> = {
  music: 'Music',
  sfx: 'Nature sound',
};

const BED_KEY = /^[a-z][a-z0-9-]{1,39}$/;

export function isBedKey(value: unknown): value is string {
  return typeof value === 'string' && BED_KEY.test(value);
}

/** Keeps only known values, in their canonical order; null when none are left. */
export function cleanList<T extends string>(values: unknown, allowed: readonly T[]): T[] | null {
  if (!Array.isArray(values)) return null;
  const kept = allowed.filter((v) => values.includes(v));
  return kept.length > 0 ? kept : null;
}

/** "Morning, Evening" or "Any time" when it fits all four. */
export function describeParts(parts: readonly DayPart[]): string {
  if (parts.length === DAY_PARTS.length) return 'Any time of day';
  return parts.map((p) => DAY_PART_LABELS[p]).join(', ');
}

export function describeTones(tones: readonly Tone[]): string {
  if (tones.length === TONES.length) return 'Any mood';
  return tones.map((t) => TONE_LABELS[t].label).join(', ');
}

/**
 * Which tracks a moment can get, for each part of day and mood, given the
 * tracks that are on. Mirrors the server's choice (fits both, else mood,
 * else any track on) so the page can show it without asking the backend.
 */
export function coverage(
  beds: readonly AdminBed[],
  part: DayPart,
  tone: Tone,
): {
  keys: string[];
  fallback: 'none' | 'mood' | 'any';
} {
  const on = beds.filter((b) => b.active);
  const byTone = on.filter((b) => b.tones.includes(tone));
  const byBoth = byTone.filter((b) => b.dayParts.includes(part));
  if (byBoth.length) return { keys: byBoth.map((b) => b.key), fallback: 'none' };
  if (byTone.length) return { keys: byTone.map((b) => b.key), fallback: 'mood' };
  return { keys: on.map((b) => b.key), fallback: 'any' };
}

/** A music track a Library script can be mixed over: its key and name. */
export interface BedOption {
  key: string;
  name: string;
}

/** The tracks to offer under a Library script: music that is on, in sort order. */
export function musicBedOptions(beds: readonly AdminBed[]): BedOption[] {
  return beds
    .filter((b) => b.active && b.kind === 'music')
    .toSorted((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map((b) => ({ key: b.key, name: b.name }));
}

/**
 * The music under a script track, in words: the track's name, "Default music"
 * when none was chosen, or the key itself when the track is no longer listed.
 */
export function bedLabel(bedKey: string | null | undefined, names: Record<string, string>): string {
  if (!bedKey) return 'Default music';
  return Object.hasOwn(names, bedKey) ? names[bedKey]! : bedKey;
}
