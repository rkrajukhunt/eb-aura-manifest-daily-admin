import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { parseUserListParams, type RawSearchParams } from '@/lib/params';
import { listUsers } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { usersQuery } from '@/queries/users';

import { UsersView } from './_view/users-view';

export const metadata: Metadata = { title: 'Users' };

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseUserListParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(usersQuery(params), () => listUsers(params))}>
      <UsersView />
    </HydrationBoundary>
  );
}
