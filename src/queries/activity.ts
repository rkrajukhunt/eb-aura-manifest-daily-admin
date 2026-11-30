import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import type { FeedParams } from '@/lib/params';
import type { Feed } from '@/lib/queries';

import { fetchJson } from './fetch-json';

export function feedUrl(params: FeedParams): Record<string, string | number | undefined> {
  return {
    window: params.window === '24h' ? undefined : params.window,
    action: params.action === 'all' ? undefined : params.action,
    system: params.includeSystem ? '1' : undefined,
    page: params.page > 1 ? params.page : undefined,
  };
}

export const activityQuery = (params: FeedParams) =>
  queryOptions({
    queryKey: ['activity', params] as const,
    queryFn: () => fetchJson<Feed>('/api/admin/activity', feedUrl(params)),
    placeholderData: keepPreviousData,
  });
