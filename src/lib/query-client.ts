import { defaultShouldDehydrateQuery, isServer, QueryClient } from '@tanstack/react-query';

/**
 * How long fetched data counts as fresh. Matches the server-side query cache's
 * fresh window (lib/cache.ts), so a tab switch inside 20 s shows what is
 * already on screen instead of refetching.
 */
export const STALE_TIME_MS = 20_000;

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        // An internal tool on a laptop: refetch when the admin comes back to the tab.
        refetchOnWindowFocus: true,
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
