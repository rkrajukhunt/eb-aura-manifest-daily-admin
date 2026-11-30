import { adminGet, rawParams } from '@/lib/api';
import { loadSupport } from '@/lib/loaders';
import { parseSupportParams } from '@/lib/params';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  loadSupport(parseSupportParams(rawParams(searchParams))),
);
