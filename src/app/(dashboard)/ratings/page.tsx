import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import type { RawSearchParams } from '@/lib/params';
import { getStoreRating } from '@/lib/queries';
import { parseRatingParams } from '@/lib/ratings';
import { prefetched } from '@/lib/server-query-client';
import { ratingsQuery } from '@/queries/ratings';

import { RatingsView } from './ratings-view';

export const metadata: Metadata = { title: 'Store rating' };

export default async function RatingsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseRatingParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(ratingsQuery(params), () => getStoreRating(params))}>
      <RatingsView />
    </HydrationBoundary>
  );
}
