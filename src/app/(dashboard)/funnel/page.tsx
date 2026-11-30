import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import type { RawSearchParams } from '@/lib/params';
import { parseFunnelParams } from '@/lib/funnel';
import { getFunnel } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { funnelQuery } from '@/queries/funnel';

import { FunnelView } from './funnel-view';

export const metadata: Metadata = { title: 'Funnel & retention' };

export default async function FunnelPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseFunnelParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(funnelQuery(params), () => getFunnel(params))}>
      <FunnelView />
    </HydrationBoundary>
  );
}
