import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { loadTestUsers } from '@/lib/loaders';
import type { RawSearchParams } from '@/lib/params';
import { prefetched } from '@/lib/server-query-client';
import { parseTestUserParams } from '@/lib/test-users';
import { testUsersQuery } from '@/queries/test-users';

import { TestUsersView } from './test-users-view';

export const metadata: Metadata = { title: 'Test users' };

export default async function TestUsersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseTestUserParams(await searchParams);
  return (
    <HydrationBoundary
      state={await prefetched(testUsersQuery(params), () => loadTestUsers(params))}
    >
      <TestUsersView />
    </HydrationBoundary>
  );
}
