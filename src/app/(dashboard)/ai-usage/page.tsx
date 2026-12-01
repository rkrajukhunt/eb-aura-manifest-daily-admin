import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import type { RawSearchParams } from '@/lib/params';
import { parseAiUsageParams } from '@/lib/ai-usage';
import { loadAiUsage } from '@/lib/loaders';
import { prefetched } from '@/lib/server-query-client';
import { aiUsageQuery } from '@/queries/ai-usage';

import { AiUsageView } from './ai-usage-view';

export const metadata: Metadata = { title: 'AI usage' };

export default async function AiUsagePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseAiUsageParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(aiUsageQuery(params), () => loadAiUsage(params))}>
      <AiUsageView />
    </HydrationBoundary>
  );
}
