import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { loadOverview } from '@/lib/loaders';
import { prefetched } from '@/lib/server-query-client';
import { overviewQuery } from '@/queries/overview';

import { OverviewView } from './_overview/overview-view';

export const metadata: Metadata = { title: 'Overview' };

export default async function OverviewPage() {
  await requireAdmin();
  return (
    <HydrationBoundary state={await prefetched(overviewQuery(), loadOverview)}>
      <OverviewView />
    </HydrationBoundary>
  );
}
