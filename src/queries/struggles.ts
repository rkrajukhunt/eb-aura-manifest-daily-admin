import type { StrugglesResult } from '@/lib/queries';
import { parseStruggleParams } from '@/lib/struggles';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const strugglesQuery = pageQuery<ReturnType<typeof parseStruggleParams>, StrugglesResult>(
  'struggles',
  '/api/admin/struggles',
  urlWithoutDefaults(parseStruggleParams),
);
