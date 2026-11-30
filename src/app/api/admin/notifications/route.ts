import { adminGet, rawParams } from '@/lib/api';
import { getNotifications } from '@/lib/queries';
import { parseNotificationParams } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  getNotifications(parseNotificationParams(rawParams(searchParams))),
);
