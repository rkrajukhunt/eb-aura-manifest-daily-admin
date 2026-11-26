/**
 * Lightweight in-memory Stale-While-Revalidate (SWR) cache for read-only
 * dashboard queries. Tab switches and revisited views serve instantly while
 * stale entries refresh quietly in the background.
 */

interface CacheEntry<T> {
  value: T;
  updatedAt: number;
}

export interface CacheOptions {
  /** Served directly without revalidation while younger than this (ms). */
  freshMs?: number;
  /** Served immediately while revalidating in the background up to this age (ms). */
  staleMs?: number;
  /** Bypass cached reads and fetch fresh data now. */
  fresh?: boolean;
}

const DEFAULT_FRESH_MS = 20_000;
const DEFAULT_STALE_MS = 120_000;
const MAX_ENTRIES = 100;

declare global {
  var __auraAdminQueryCache:
    | {
        entries: Map<string, CacheEntry<unknown>>;
        inFlight: Map<string, Promise<unknown>>;
      }
    | undefined;
}

function store() {
  return (globalThis.__auraAdminQueryCache ??= {
    entries: new Map(),
    inFlight: new Map(),
  });
}

function setEntry<T>(key: string, value: T): void {
  const { entries } = store();
  if (entries.has(key)) entries.delete(key);
  entries.set(key, { value, updatedAt: Date.now() });
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}

function runLoader<T>(key: string, loader: () => Promise<T>, forceNew = false): Promise<T> {
  const { inFlight } = store();
  if (!forceNew) {
    const existing = inFlight.get(key) as Promise<T> | undefined;
    if (existing) return existing;
  }

  const promise = loader()
    .then((value) => {
      setEntry(key, value);
      return value;
    })
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    });

  inFlight.set(key, promise);
  return promise;
}

export async function cachedQuery<T>(
  key: string,
  loader: () => Promise<T>,
  options?: CacheOptions,
): Promise<T> {
  const freshMs = options?.freshMs ?? DEFAULT_FRESH_MS;
  const staleMs = options?.staleMs ?? DEFAULT_STALE_MS;

  if (options?.fresh) {
    return runLoader(key, loader, true);
  }

  const entry = store().entries.get(key) as CacheEntry<T> | undefined;
  if (entry) {
    const age = Date.now() - entry.updatedAt;
    if (age < freshMs) {
      return entry.value;
    }
    if (age < staleMs) {
      void runLoader(key, loader).catch(() => undefined);
      return entry.value;
    }
  }

  return runLoader(key, loader);
}

export function hasCachedQuery(key: string, maxAgeMs = DEFAULT_STALE_MS): boolean {
  const entry = store().entries.get(key);
  if (!entry) return false;
  return Date.now() - entry.updatedAt < maxAgeMs;
}

export function invalidateQueryCache(prefix?: string): void {
  const { entries, inFlight } = store();
  if (!prefix) {
    entries.clear();
    inFlight.clear();
    return;
  }
  for (const key of entries.keys()) {
    if (key.startsWith(prefix)) entries.delete(key);
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(prefix)) inFlight.delete(key);
  }
}
