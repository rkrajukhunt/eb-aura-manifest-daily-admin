import { adminGet, rawParams } from '@/lib/api';
import { getSubscriptions } from '@/lib/queries';
import { parseSubscriptionParams } from '@/lib/subscriptions';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  getSubscriptions(parseSubscriptionParams(rawParams(searchParams))),
);
