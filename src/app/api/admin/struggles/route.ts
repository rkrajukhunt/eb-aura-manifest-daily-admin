import { adminGet, rawParams } from '@/lib/api';
import { getStruggles } from '@/lib/queries';
import { parseStruggleParams } from '@/lib/struggles';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  getStruggles(parseStruggleParams(rawParams(searchParams))),
);
