import { aiUsageUrlParams, type AiUsageParams } from '@/lib/ai-usage';
import type { AiUsagePageData } from '@/lib/loaders';

import { pageQuery } from './page-query';

export const aiUsageQuery = pageQuery<AiUsageParams, AiUsagePageData>(
  'ai-usage',
  '/api/admin/ai-usage',
  aiUsageUrlParams,
);
