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
 * Runs one page's query on the server (calling the loader directly, not the
 * Route Handler) and returns the state for <HydrationBoundary>. It waits for
 * the data, so a page change swaps straight to the finished page with no
 * loading skeleton; the server's warm query cache makes that wait ~20-40 ms.
 */
export async function prefetched<T>(
  options: { queryKey: QueryKey },
  queryFn: () => Promise<T>,
): Promise<DehydratedState> {
  const queryClient = getServerQueryClient();
  await queryClient.prefetchQuery({ queryKey: options.queryKey, queryFn });
  return dehydrate(queryClient);
}
