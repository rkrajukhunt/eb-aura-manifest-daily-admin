import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { parseAdsRange } from '@/lib/ads';
import { requireAdmin } from '@/lib/auth';
import { loadAds } from '@/lib/loaders';
import type { RawSearchParams } from '@/lib/params';
import { prefetched } from '@/lib/server-query-client';
import { adsQuery } from '@/queries/ads';

import { AdsView } from './ads-view';

export const metadata: Metadata = { title: 'Ads' };

/**
 * Ads (#46): what Meta spend buys. Read-only, from the tables the backend
 * crons fill (#44) and Android install attribution (#45). See
 * src/lib/ads-queries.ts for where every number comes from.
 */
export default async function AdsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const range = parseAdsRange(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(adsQuery(range), () => loadAds(range))}>
      <AdsView />
    </HydrationBoundary>
  );
}
