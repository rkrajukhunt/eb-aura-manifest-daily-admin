import { parseProfitParams } from '@/lib/profit';
import type { ProfitResult } from '@/lib/queries';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const profitQuery = pageQuery<ReturnType<typeof parseProfitParams>, ProfitResult>(
  'profit',
  '/api/admin/profit',
  urlWithoutDefaults(parseProfitParams),
);
