import 'server-only';

import { dehydrate, type DehydratedState, type QueryKey } from '@tanstack/react-query';
import { cache } from 'react';

import { makeQueryClient } from './query-client';

/**
 * The QueryClient for the current server request. Server Components prefetch
 * into it and hand the result to the browser with <HydrationBoundary>.
 * `cache` scopes it to one request, so data never leaks between admins.
 */
export const getServerQueryClient = cache(makeQueryClient);

/**
 * Starts one page's query on the server (calling the loader directly, not the
 * Route Handler) without waiting for it, and returns the state for
 * <HydrationBoundary>. The pending query streams to the browser, so the page
 * shell paints at once and the data fills in when Postgres answers.
 */
export function prefetched<T>(
  options: { queryKey: QueryKey },
  queryFn: () => Promise<T>,
): DehydratedState {
  const queryClient = getServerQueryClient();
  void queryClient.prefetchQuery({ queryKey: options.queryKey, queryFn });
  return dehydrate(queryClient);
}
