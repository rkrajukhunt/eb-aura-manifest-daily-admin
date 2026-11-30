import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { parseFeedParams, type RawSearchParams } from '@/lib/params';
import { getFeed } from '@/lib/queries';
import { getServerQueryClient } from '@/lib/server-query-client';
import { activityQuery } from '@/queries/activity';

import { ActivityView } from './activity-view';

export const metadata: Metadata = { title: 'Activity' };

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseFeedParams(await searchParams);
  const queryClient = getServerQueryClient();
  await queryClient.prefetchQuery({ ...activityQuery(params), queryFn: () => getFeed(params) });
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ActivityView />
    </HydrationBoundary>
  );
}
