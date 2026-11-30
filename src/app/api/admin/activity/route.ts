import { adminGet, rawParams } from '@/lib/api';
import { parseFeedParams } from '@/lib/params';
import { getFeed } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) => getFeed(parseFeedParams(rawParams(searchParams))));
