import { adminGet, rawParams } from '@/lib/api';
import { parseJobParams } from '@/lib/jobs';
import { getJobs } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) => getJobs(parseJobParams(rawParams(searchParams))));
