import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import type { RawSearchParams } from '@/lib/params';

import { fetchJson } from './fetch-json';

type UrlValue = string | number | boolean | null | undefined;

/**
 * Parsed params → URL params, for pages whose param names match their URL
 * keys (`range`, `segment`, `page`, …): anything equal to what the parser
 * returns for an empty URL is left out.
 */
export function urlWithoutDefaults<P extends object>(
  parse: (raw: RawSearchParams) => P,
): (params: P) => Record<string, UrlValue> {
  const defaults = parse({}) as Record<string, unknown>;
  return (params) =>
    Object.fromEntries(
      Object.entries(params as Record<string, UrlValue>).filter(
        ([key, value]) => value !== defaults[key],
      ),
    );
}

/** A page's query: keyed on its parsed params, read from its /api/admin route. */
export function pageQuery<P, T>(
  name: string,
  path: string,
  toUrl: (params: P) => Record<string, UrlValue>,
) {
  return (params: P) =>
    queryOptions({
      queryKey: [name, params] as const,
      queryFn: () => fetchJson<T>(path, toUrl(params)),
      placeholderData: keepPreviousData,
    });
}
