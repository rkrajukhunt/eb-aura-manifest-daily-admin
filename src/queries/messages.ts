import { queryOptions } from '@tanstack/react-query';

import type { AdminMessages } from '@/lib/queries';

import { fetchJson } from './fetch-json';

export const messagesQuery = queryOptions({
  queryKey: ['messages'] as const,
  queryFn: () => fetchJson<AdminMessages | null>('/api/admin/messages'),
});
