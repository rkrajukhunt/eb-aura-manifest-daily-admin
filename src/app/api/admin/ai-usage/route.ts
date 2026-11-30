import { adminGet, rawParams } from '@/lib/api';
import { loadAiUsage } from '@/lib/loaders';
import { parseAiUsageParams } from '@/lib/ai-usage';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  loadAiUsage(parseAiUsageParams(rawParams(searchParams))),
);
