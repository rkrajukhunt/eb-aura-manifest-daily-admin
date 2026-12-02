import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import type { RawSearchParams } from '@/lib/params';
import { parseProfitParams } from '@/lib/profit';
import { getProfit } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { profitQuery } from '@/queries/profit';

import { ProfitView } from './profit-view';

export const metadata: Metadata = { title: 'Profit' };

export default async function ProfitPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseProfitParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(profitQuery(params), () => getProfit(params))}>
      <ProfitView />
    </HydrationBoundary>
  );
}
