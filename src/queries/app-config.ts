import { queryOptions } from '@tanstack/react-query';

import type { AppConfigPageData } from '@/lib/loaders';

import { fetchJson } from './fetch-json';

/** App versions and switches. No params: one page, saved through server actions. */
export const appConfigQuery = () =>
  queryOptions({
    queryKey: ['app-config'] as const,
    queryFn: () => fetchJson<AppConfigPageData>('/api/admin/app-config', {}),
  });
