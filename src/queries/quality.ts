import { parseQualityParams } from '@/lib/quality';
import type { QualityResult } from '@/lib/queries';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const qualityQuery = pageQuery<ReturnType<typeof parseQualityParams>, QualityResult>(
  'quality',
  '/api/admin/quality',
  urlWithoutDefaults(parseQualityParams),
);
