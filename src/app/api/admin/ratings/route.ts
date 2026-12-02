import { adminGet, rawParams } from '@/lib/api';
import { getStoreRating } from '@/lib/queries';
import { parseRatingParams } from '@/lib/ratings';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  getStoreRating(parseRatingParams(rawParams(searchParams))),
);
