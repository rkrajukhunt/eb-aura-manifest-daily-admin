import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { getSubscriptions } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { parseSubscriptionParams, type RawParams } from '@/lib/subscriptions';
import { subscriptionsQuery } from '@/queries/subscriptions';

import { SubscriptionsView } from './subscriptions-view';

export const metadata: Metadata = { title: 'Subscriptions' };

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  await requireAdmin();
  const params = parseSubscriptionParams(await searchParams);
  return (
    <HydrationBoundary
      state={await prefetched(subscriptionsQuery(params), () => getSubscriptions(params))}
    >
      <SubscriptionsView />
    </HydrationBoundary>
  );
}
