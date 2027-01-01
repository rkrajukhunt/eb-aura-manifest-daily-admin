import { queryOptions } from '@tanstack/react-query';

import type { SupportPageData } from '@/lib/loaders';
import { parseSupportParams, type SupportParams } from '@/lib/params';
import type { SupportTicketDetail } from '@/lib/queries';

import { fetchJson } from './fetch-json';
import { pageQuery, urlWithoutDefaults } from './page-query';

export const supportQuery = pageQuery<SupportParams, SupportPageData>(
  'support',
  '/api/admin/support',
  urlWithoutDefaults(parseSupportParams),
);

/** One ticket with its conversation. */
export const supportTicketQuery = (id: string) =>
  queryOptions({
    queryKey: ['support-ticket', id] as const,
    queryFn: () => fetchJson<SupportTicketDetail>(`/api/admin/support/${id}`, {}),
  });
