import { queryOptions } from '@tanstack/react-query';

import type { OverviewData } from '@/lib/loaders';

import { fetchJson } from './fetch-json';

export const overviewQuery = () =>
  queryOptions({
    queryKey: ['overview'] as const,
    queryFn: () => fetchJson<OverviewData>('/api/admin/overview'),
  });
