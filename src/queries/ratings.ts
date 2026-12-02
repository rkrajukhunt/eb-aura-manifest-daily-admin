import type { RatingResult } from '@/lib/queries';
import { parseRatingParams } from '@/lib/ratings';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const ratingsQuery = pageQuery<ReturnType<typeof parseRatingParams>, RatingResult>(
  'ratings',
  '/api/admin/ratings',
  urlWithoutDefaults(parseRatingParams),
);
