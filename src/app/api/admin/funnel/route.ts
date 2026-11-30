import { adminGet, rawParams } from '@/lib/api';
import { getFunnel } from '@/lib/queries';
import { parseFunnelParams } from '@/lib/funnel';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  getFunnel(parseFunnelParams(rawParams(searchParams))),
);
