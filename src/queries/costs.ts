import { parseCostParams } from '@/lib/costs';
import type { CostsResult } from '@/lib/queries';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const costsQuery = pageQuery<ReturnType<typeof parseCostParams>, CostsResult>(
  'costs',
  '/api/admin/costs',
  urlWithoutDefaults(parseCostParams),
);
