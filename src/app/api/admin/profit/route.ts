import { adminGet, rawParams } from '@/lib/api';
import { parseProfitParams } from '@/lib/profit';
import { getProfit } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  getProfit(parseProfitParams(rawParams(searchParams))),
);
