import { adminGet } from '@/lib/api';
import { loadOverview } from '@/lib/loaders';

export const dynamic = 'force-dynamic';

export const GET = adminGet(() => loadOverview());
