import { adminGet } from '@/lib/api';
import { getAdminMessages } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const GET = adminGet(() => getAdminMessages());
