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
 * Prefetches one page's query on the server (calling the loader directly, not
 * the Route Handler) and returns the state for <HydrationBoundary>.
 */
export async function prefetched<T>(
  options: { queryKey: QueryKey },
  queryFn: () => Promise<T>,
): Promise<DehydratedState> {
  const queryClient = getServerQueryClient();
  await queryClient.prefetchQuery({ queryKey: options.queryKey, queryFn });
  return dehydrate(queryClient);
}
