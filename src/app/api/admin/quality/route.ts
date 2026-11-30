import { adminGet, rawParams } from '@/lib/api';
import { getQuality } from '@/lib/queries';
import { parseQualityParams } from '@/lib/quality';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  getQuality(parseQualityParams(rawParams(searchParams))),
);
