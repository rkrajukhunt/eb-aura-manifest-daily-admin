import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import type { RawSearchParams } from '@/lib/params';
import { parseCostParams } from '@/lib/costs';
import { getCosts } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { costsQuery } from '@/queries/costs';

import { CostsView } from './costs-view';

export const metadata: Metadata = { title: 'Voice & storage' };

export default async function CostsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseCostParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(costsQuery(params), () => getCosts(params))}>
      <CostsView />
    </HydrationBoundary>
  );
}
