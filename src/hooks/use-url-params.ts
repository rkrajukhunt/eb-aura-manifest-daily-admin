'use client';

import { parseAsString, useQueryStates } from 'nuqs';
import { useMemo } from 'react';

/**
 * Read and write a page's filters in the URL (nuqs, shallow: the URL changes
 * without a server round-trip, and TanStack Query fetches the new data).
 *
 * Values are raw strings; each page parses them with its existing
 * `parseXParams` function from src/lib, so the server page, the Route Handler
 * and the browser all read a URL the same way. Setting a value to null (or
 * to its default) removes it from the URL.
 */
export function useUrlParams<K extends string>(keys: readonly K[]) {
  const parsers = useMemo(
    () =>
      Object.fromEntries(keys.map((key) => [key, parseAsString])) as Record<
        K,
        typeof parseAsString
      >,
    // keys is a module-level constant on every caller
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return useQueryStates(parsers, { shallow: true, history: 'push' });
}
