import { adminGet, rawParams } from '@/lib/api';
import { getCosts } from '@/lib/queries';
import { parseCostParams } from '@/lib/costs';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) => getCosts(parseCostParams(rawParams(searchParams))));
