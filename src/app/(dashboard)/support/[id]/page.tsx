import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { requireAdmin } from '@/lib/auth';
import { isUuid } from '@/lib/params';
import { getSupportTicket } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { supportTicketQuery } from '@/queries/support';

import { TicketView } from './ticket-view';

export const metadata: Metadata = { title: 'Support ticket' };

/** One support ticket as a conversation: read it, answer, set its status. */
export default async function SupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const ticket = isUuid(id) ? await getSupportTicket(id) : null;
  if (!ticket) notFound();
  return (
    <HydrationBoundary state={await prefetched(supportTicketQuery(id), async () => ticket)}>
      <TicketView id={id} />
    </HydrationBoundary>
  );
}
