import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { parseJobParams, type RawParams } from '@/lib/jobs';
import { getJobs } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { jobsQuery } from '@/queries/jobs';

import { JobsView } from './jobs-view';

export const metadata: Metadata = { title: 'Generation jobs' };

export default async function JobsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseJobParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(jobsQuery(params), () => getJobs(params))}>
      <JobsView />
    </HydrationBoundary>
  );
}
