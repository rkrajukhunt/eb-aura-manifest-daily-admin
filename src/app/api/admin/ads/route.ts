import { parseAdsRange } from '@/lib/ads';
import { adminGet, rawParams } from '@/lib/api';
import { loadAds } from '@/lib/loaders';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) => loadAds(parseAdsRange(rawParams(searchParams))));
