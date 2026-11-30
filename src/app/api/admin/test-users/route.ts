import { adminGet, rawParams } from '@/lib/api';
import { loadTestUsers } from '@/lib/loaders';
import { parseTestUserParams } from '@/lib/test-users';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  loadTestUsers(parseTestUserParams(rawParams(searchParams))),
);
