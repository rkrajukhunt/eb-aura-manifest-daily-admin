'use client';

import { useCallback, useMemo } from 'react';

import type { RawSearchParams } from '@/lib/params';

import { useUrlParams } from './use-url-params';

/**
 * A list page's filters: the URL keys it owns, parsed by the page's existing
 * `parseXParams` (the same function the server page and the Route Handler
 * use, so all three agree on what a URL means).
 *
 * `update` writes raw URL values; `null` or `''` removes a key. Changing any
 * filter goes back to page 1 unless the change sets `page` itself.
 */
export function useListParams<K extends string, T>(
  keys: readonly K[],
  parse: (raw: RawSearchParams) => T,
) {
  const [raw, setRaw] = useUrlParams(keys);

  const params = useMemo(() => {
    const record: RawSearchParams = {};
    for (const key of keys) record[key] = raw[key] ?? undefined;
    return parse(record);
    // keys and parse are module-level constants on every caller
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw]);

  const update = useCallback(
    (changes: Partial<Record<K, string | null>>) => {
      const next: Partial<Record<K, string | null>> = {};
      if ((keys as readonly string[]).includes('page') && !('page' in changes)) {
        next['page' as K] = null;
      }
      for (const [key, value] of Object.entries(changes) as [K, string | null | undefined][]) {
        next[key] = value === '' || value === undefined ? null : value;
      }
      void setRaw(next as Parameters<typeof setRaw>[0]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setRaw],
  );

  return { params, raw, update };
}

/** `null` when `value` is the default, so the URL stays clean. */
export function unlessDefault<V extends string>(value: V, fallback: V): V | null {
  return value === fallback ? null : value;
}
