/**
 * Read cache for the dashboard's queries: a page change never waits on
 * Postgres once its data has been read. Entries stay until an admin presses
 * Refresh (or a save changes the data); MAX_AGE_S is only a safety ceiling.
 *
 * Two layers:
 * - Next.js's data cache (`unstable_cache`), shared by every server instance,
 *   so a cold Vercel function serves the last read instead of hitting the DB.
 *   Each entry is tagged with its group ("users", "jobs", …) for Refresh.
 * - A per-process memory map, used only where Next's cache isn't there
 *   (unit tests, scripts), with the same "until invalidated" rule.
 *
 * Concurrent reads of the same key share one loader call either way.
 */

/** Safety ceiling: data older than this is re-read once on the next visit. */
export const MAX_AGE_S = 60 * 60;
const MAX_AGE_MS = MAX_AGE_S * 1000;
const MAX_ENTRIES = 200;
const ROOT_TAG = 'aura-admin';

export interface CacheOptions {
  /** Skip every cache layer and read the database now (writes check against this). */
  fresh?: boolean;
}

interface CacheEntry<T> {
  value: T;
  updatedAt: number;
}

/** What the cache needs from Next.js; swapped out in tests. */
export interface PersistentCache {
  /** Reads through the shared cache. Returns `MISSING_STORE` when there is no store here. */
  read<T>(key: string, group: string, loader: () => Promise<T>): Promise<T | typeof MISSING_STORE>;
  /** Drops every entry of a group, or all entries. Throws only when nothing could be done. */
  invalidate(group: string | null): void;
}

export const MISSING_STORE: unique symbol = Symbol('missing-store');

declare global {
  var __auraAdminQueryCache:
    | {
        entries: Map<string, CacheEntry<unknown>>;
        inFlight: Map<string, Promise<unknown>>;
        /** Keys this process has served from either layer (for pre-warming). */
        known: Map<string, number>;
        persistent: Promise<PersistentCache | null> | undefined;
      }
    | undefined;
}

function store() {
  return (globalThis.__auraAdminQueryCache ??= {
    entries: new Map(),
    inFlight: new Map(),
    known: new Map(),
    persistent: undefined,
  });
}

/** The part of a key before its first ":" — "users:{…}" → "users", "overview" → "overview". */
export function groupOf(key: string): string {
  const i = key.indexOf(':');
  return i === -1 ? key : key.slice(0, i);
}

export function tagFor(group: string): string {
  return `${ROOT_TAG}:${group}`;
}

function nextPersistentCache(): Promise<PersistentCache | null> {
  return import('next/cache').then(
    (next): PersistentCache => ({
      async read(key, group, loader) {
        try {
          return await next.unstable_cache(loader, [ROOT_TAG, key], {
            tags: [ROOT_TAG, tagFor(group)],
            revalidate: MAX_AGE_S,
          })();
        } catch (error) {
          // Outside a Next.js request (tests, scripts) there is no data cache.
          if (error instanceof Error && error.message.includes('incrementalCache missing')) {
            return MISSING_STORE;
          }
          throw error;
        }
      },
      invalidate(group) {
        const tag = group ? tagFor(group) : ROOT_TAG;
        try {
          // In a Server Action: gone now, so the very next read is new.
          next.updateTag(tag);
        } catch {
          // In a Route Handler (or elsewhere): expire it at once.
          next.revalidateTag(tag, { expire: 0 });
        }
      },
    }),
    () => null,
  );
}

function persistent(): Promise<PersistentCache | null> {
  const s = store();
  return (s.persistent ??= nextPersistentCache());
}

/** Tests only: use this instead of Next's data cache (null = memory only). */
export function setPersistentCache(cache: PersistentCache | null): void {
  store().persistent = Promise.resolve(cache);
}

function remember<T>(key: string, value: T): void {
  const { entries } = store();
  if (entries.has(key)) entries.delete(key);
  entries.set(key, { value, updatedAt: Date.now() });
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}

function markKnown(key: string): void {
  const { known } = store();
  known.delete(key);
  known.set(key, Date.now());
  while (known.size > MAX_ENTRIES) {
    const oldest = known.keys().next().value;
    if (oldest === undefined) break;
    known.delete(oldest);
  }
}

async function read<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const shared = await persistent();
  if (shared) {
    const value = await shared.read(key, groupOf(key), loader);
    if (value !== MISSING_STORE) return value;
  }

  const entry = store().entries.get(key) as CacheEntry<T> | undefined;
  if (entry && Date.now() - entry.updatedAt < MAX_AGE_MS) return entry.value;
  const value = await loader();
  remember(key, value);
  return value;
}

export async function cachedQuery<T>(
  key: string,
  loader: () => Promise<T>,
  options?: CacheOptions,
): Promise<T> {
  if (options?.fresh) return loader();

  const { inFlight } = store();
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = read(key, loader)
    .then((value) => {
      markKnown(key);
      return value;
    })
    .finally(() => {
      if (inFlight.get(key) === promise) inFlight.delete(key);
    });
  inFlight.set(key, promise);
  return promise;
}

/** Whether this process has served `key` recently (so pre-warming can skip it). */
export function hasCachedQuery(key: string, maxAgeMs = MAX_AGE_MS): boolean {
  const at = store().known.get(key);
  return at !== undefined && Date.now() - at < maxAgeMs;
}

/**
 * Forgets one group's cached reads ("users", "app-config", "web-support:"…),
 * or all of them, in this process and in the shared cache, so the next read
 * goes to the database.
 */
export async function invalidateQueryCache(group?: string): Promise<void> {
  const name = group ? groupOf(group) : null;
  const { entries, inFlight, known } = store();
  for (const map of [entries, inFlight, known]) {
    if (name === null) map.clear();
    else for (const key of map.keys()) if (groupOf(key) === name) map.delete(key);
  }

  const shared = await persistent();
  try {
    shared?.invalidate(name);
  } catch {
    // During a render Next refuses tag changes; memory is already cleared.
  }
}
