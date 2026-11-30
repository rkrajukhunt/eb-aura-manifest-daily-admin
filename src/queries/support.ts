import type { SupportPageData } from '@/lib/loaders';
import { parseSupportParams, type SupportParams } from '@/lib/params';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const supportQuery = pageQuery<SupportParams, SupportPageData>(
  'support',
  '/api/admin/support',
  urlWithoutDefaults(parseSupportParams),
);
