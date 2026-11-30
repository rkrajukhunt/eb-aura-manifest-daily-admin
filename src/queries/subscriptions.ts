import type { Subscriptions } from '@/lib/queries';
import { parseSubscriptionParams, type SubscriptionParams } from '@/lib/subscriptions';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const subscriptionsQuery = pageQuery<SubscriptionParams, Subscriptions>(
  'subscriptions',
  '/api/admin/subscriptions',
  urlWithoutDefaults(parseSubscriptionParams),
);
