import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import type { RawSearchParams } from '@/lib/params';
import { getStruggles } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { parseStruggleParams } from '@/lib/struggles';
import { strugglesQuery } from '@/queries/struggles';

import { StrugglesView } from './struggles-view';

export const metadata: Metadata = { title: 'User struggles' };

export default async function StrugglesPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseStruggleParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(strugglesQuery(params), () => getStruggles(params))}>
      <StrugglesView />
    </HydrationBoundary>
  );
}
