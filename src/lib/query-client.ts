import { defaultShouldDehydrateQuery, isServer, QueryClient } from '@tanstack/react-query';

/**
 * Fetched data stays fresh until Refresh (hooks/use-refresh-data.ts) marks it
 * stale: going back to a page shows what was already loaded, with no request.
 */
export const STALE_TIME_MS = Number.POSITIVE_INFINITY;

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        // Coming back to the tab is not a reason to hit the database.
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: 1,
      },
      dehydrate: {
        // Also hand over queries a Server Component started but did not await,
        // so the client picks them up while they stream in.
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) || query.state.status === 'pending',
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

/**
 * One QueryClient per request on the server (never shared between admins),
 * one for the whole session in the browser.
 */
export function getQueryClient(): QueryClient {
  if (isServer) return makeQueryClient();
  return (browserQueryClient ??= makeQueryClient());
}
