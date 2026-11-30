import { parseFunnelParams } from '@/lib/funnel';
import type { FunnelResult } from '@/lib/queries';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const funnelQuery = pageQuery<ReturnType<typeof parseFunnelParams>, FunnelResult>(
  'funnel',
  '/api/admin/funnel',
  urlWithoutDefaults(parseFunnelParams),
);
