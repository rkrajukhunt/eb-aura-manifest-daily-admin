'use server';

import { requireAdmin } from '@/lib/auth';
import { invalidateQueryCache } from '@/lib/cache';

/** Clears the short-lived query cache so the next refresh fetches live from Postgres. */
export async function refreshDashboardCache(): Promise<void> {
  await requireAdmin();
  invalidateQueryCache();
}
