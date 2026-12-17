'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

/**
 * Which users the admin has emailed, ticked by hand on the Users page.
 *
 * Saved in this browser only (localStorage): no database or backend change, so
 * the dashboard stays read-only. Ticks do not follow you to another browser or
 * computer, and clearing site data erases them.
 *
 * Stored as { [userId]: ISO time it was ticked }.
 */

const KEY = 'aura-admin:mailed-users';
const listeners = new Set<() => void>();

function read(): string {
  try {
    return window.localStorage.getItem(KEY) ?? '{}';
  } catch {
    return '{}';
  }
}

function parse(raw: string): Record<string, string> {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    );
  } catch {
    return {};
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Another tab ticked or unticked someone.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

function write(next: Record<string, string>) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the tick just doesn't stick.
  }
  for (const listener of listeners) listener();
}

export function useMailedUsers() {
  // The raw string is the snapshot, so React only re-renders when it changes.
  const raw = useSyncExternalStore(subscribe, read, () => '{}');
  const mailed = useMemo(() => parse(raw), [raw]);

  const setMailed = useCallback((userId: string, value: boolean) => {
    const next = parse(read());
    if (value) next[userId] = new Date().toISOString();
    else delete next[userId];
    write(next);
  }, []);

  return { mailed, setMailed };
}
