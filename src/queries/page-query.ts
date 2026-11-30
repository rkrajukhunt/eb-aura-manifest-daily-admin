import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import { urlWithoutDefaults } from '@/lib/url-state';

import { fetchJson } from './fetch-json';

type UrlValue = string | number | boolean | null | undefined;

export { urlWithoutDefaults };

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
