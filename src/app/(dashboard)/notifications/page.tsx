import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import type { RawSearchParams } from '@/lib/params';
import { parseNotificationParams } from '@/lib/notifications';
import { getNotifications } from '@/lib/queries';
import { prefetched } from '@/lib/server-query-client';
import { notificationsQuery } from '@/queries/notifications';

import { NotificationsView } from './notifications-view';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseNotificationParams(await searchParams);
  return (
    <HydrationBoundary
      state={await prefetched(notificationsQuery(params), () => getNotifications(params))}
    >
      <NotificationsView />
    </HydrationBoundary>
  );
}
