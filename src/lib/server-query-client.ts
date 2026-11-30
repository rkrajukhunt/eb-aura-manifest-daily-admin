import 'server-only';

import { cache } from 'react';

import { makeQueryClient } from './query-client';

/**
 * The QueryClient for the current server request. Server Components prefetch
 * into it and hand the result to the browser with <HydrationBoundary>.
 * `cache` scopes it to one request, so data never leaks between admins.
 */
export const getServerQueryClient = cache(makeQueryClient);
