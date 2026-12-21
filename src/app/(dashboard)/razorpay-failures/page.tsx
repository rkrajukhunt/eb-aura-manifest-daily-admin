import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { getRazorpayFailures } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { razorpayFailuresQuery } from '@/queries/razorpay-failures';

import { RazorpayFailuresView } from './razorpay-failures-view';

export const metadata: Metadata = { title: 'Razorpay failures' };

export default async function RazorpayFailuresPage() {
  await requireAdmin();
  return (
    <HydrationBoundary
      state={await prefetched(razorpayFailuresQuery({}), () => getRazorpayFailures())}
    >
      <RazorpayFailuresView />
    </HydrationBoundary>
  );
}
