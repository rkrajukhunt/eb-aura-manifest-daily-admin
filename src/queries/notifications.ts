import { parseNotificationParams } from '@/lib/notifications';
import type { NotificationsResult } from '@/lib/queries';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const notificationsQuery = pageQuery<
  ReturnType<typeof parseNotificationParams>,
  NotificationsResult
>('notifications', '/api/admin/notifications', urlWithoutDefaults(parseNotificationParams));
