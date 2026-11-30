import type { AdsRange } from '@/lib/ads';
import type { AdsPageData } from '@/lib/loaders';

import { pageQuery } from './page-query';

export const adsQuery = pageQuery<AdsRange, AdsPageData>('ads', '/api/admin/ads', (range) => ({
  range: range.key === '7d' ? undefined : range.key,
  from: range.key === 'custom' ? range.from : undefined,
  to: range.key === 'custom' ? range.to : undefined,
}));
