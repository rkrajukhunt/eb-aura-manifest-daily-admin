import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { parseFeedbackParams } from '@/lib/feedback';
import type { RawSearchParams } from '@/lib/params';
import { getMomentFeedback } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { feedbackQuery } from '@/queries/feedback';

import { FeedbackView } from './feedback-view';

export const metadata: Metadata = { title: 'Moment feedback' };

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseFeedbackParams(await searchParams);
  return (
    <HydrationBoundary
      state={await prefetched(feedbackQuery(params), () => getMomentFeedback(params))}
    >
      <FeedbackView />
    </HydrationBoundary>
  );
}
