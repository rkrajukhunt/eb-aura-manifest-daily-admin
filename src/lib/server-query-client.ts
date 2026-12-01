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
 * How long a page waits for its data before it streams a skeleton instead.
 * Cached reads land well inside this, so a revisit swaps straight to the
 * finished page; a first read from the database never holds the page change.
 */
export const PREFETCH_WAIT_MS = 60;

/**
 * Starts one page's query on the server (calling the loader directly, not the
 * Route Handler) and returns the state for <HydrationBoundary>. If the data
 * isn't there within PREFETCH_WAIT_MS, the page renders now with the query
 * still pending: its promise streams to the browser, which shows the view's
 * skeleton until the data arrives. No second request is made for it.
 */
export async function prefetched<T>(
  options: { queryKey: QueryKey },
  queryFn: () => Promise<T>,
): Promise<DehydratedState> {
  const queryClient = getServerQueryClient();
  const done = queryClient.prefetchQuery({ queryKey: options.queryKey, queryFn });
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    done,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, PREFETCH_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  return dehydrate(queryClient);
}
