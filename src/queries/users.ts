import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import { DEFAULT_USER_SORT, type UserListParams } from '@/lib/params';
import type { UserList } from '@/lib/queries';

import { fetchJson } from './fetch-json';

/** The URL form of the users filters (defaults left out). */
export function userListUrl(params: UserListParams): Record<string, string | number | undefined> {
  return {
    q: params.q || undefined,
    active: params.active === 'all' ? undefined : params.active,
    plan: params.plan === 'all' ? undefined : params.plan,
    onboarding: params.onboarding === 'all' ? undefined : params.onboarding,
    sort: params.sort === DEFAULT_USER_SORT ? undefined : params.sort,
    platform: params.platform === 'all' ? undefined : params.platform,
    below: params.appBelow ?? undefined,
    country: params.country === 'all' ? undefined : params.country,
    from: params.from === 'all' ? undefined : params.from,
    page: params.page > 1 ? params.page : undefined,
  };
}

export const usersQuery = (params: UserListParams) =>
  queryOptions({
    queryKey: ['users', params] as const,
    queryFn: () => fetchJson<UserList>('/api/admin/users', userListUrl(params)),
    placeholderData: keepPreviousData,
  });
