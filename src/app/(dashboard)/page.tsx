import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { loadOverview } from '@/lib/loaders';
import { getServerQueryClient } from '@/lib/server-query-client';
import { overviewQuery } from '@/queries/overview';

import { OverviewView } from './_overview/overview-view';

export const metadata: Metadata = { title: 'Overview' };

export default async function OverviewPage() {
  await requireAdmin();
  const queryClient = getServerQueryClient();
  await queryClient.prefetchQuery({ ...overviewQuery(), queryFn: loadOverview });
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <OverviewView />
    </HydrationBoundary>
  );
}
