import { adminGet } from '@/lib/api';
import { loadAppConfig } from '@/lib/loaders';

export const dynamic = 'force-dynamic';

export const GET = adminGet(() => loadAppConfig());
