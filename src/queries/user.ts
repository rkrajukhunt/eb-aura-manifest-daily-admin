import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import type { UserDataPageData, UserPageData } from '@/lib/loaders';
import type { UserDataPages, UserDetailPages } from '@/lib/params';
import type { RefundCardData } from '@/lib/refunds';

import { fetchJson } from './fetch-json';

/** Each list's page, defaults left out of the URL. */
export function pagesUrl(pages: object): Record<string, number | undefined> {
  return Object.fromEntries(
    Object.entries(pages as Record<string, number>).map(([key, page]) => [
      key,
      page > 1 ? page : undefined,
    ]),
  );
}

export const userQuery = (id: string, pages: UserDetailPages) =>
  queryOptions({
    queryKey: ['user', id, pages] as const,
    queryFn: () =>
      fetchJson<UserPageData>(`/api/admin/users/${encodeURIComponent(id)}`, pagesUrl(pages)),
    placeholderData: keepPreviousData,
  });

export const refundQuotesQuery = (id: string) =>
  queryOptions({
    queryKey: ['refund-quotes', id] as const,
    queryFn: () =>
      fetchJson<RefundCardData>(`/api/admin/users/${encodeURIComponent(id)}/refund-quotes`),
  });

export const userDataQuery = (id: string, pages: UserDataPages) =>
  queryOptions({
    queryKey: ['user-data', id, pages] as const,
    queryFn: () =>
      fetchJson<UserDataPageData>(
        `/api/admin/users/${encodeURIComponent(id)}/data`,
        pagesUrl(pages),
      ),
    placeholderData: keepPreviousData,
  });
