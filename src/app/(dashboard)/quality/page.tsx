import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import type { RawSearchParams } from '@/lib/params';
import { parseQualityParams } from '@/lib/quality';
import { getQuality } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { qualityQuery } from '@/queries/quality';

import { QualityView } from './quality-view';

export const metadata: Metadata = { title: 'Quality & safety' };

export default async function QualityPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseQualityParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(qualityQuery(params), () => getQuality(params))}>
      <QualityView />
    </HydrationBoundary>
  );
}
