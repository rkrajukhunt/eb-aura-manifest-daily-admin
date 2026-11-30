import { adminGet, rawParams } from '@/lib/api';
import { parseUserListParams } from '@/lib/params';
import { listUsers } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  listUsers(parseUserListParams(rawParams(searchParams))),
);
