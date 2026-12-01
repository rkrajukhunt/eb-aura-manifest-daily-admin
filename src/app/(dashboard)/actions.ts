'use server';

import { requireAdmin } from '@/lib/auth';
import { invalidateQueryCache } from '@/lib/cache';
import { groupsFor } from '@/lib/refresh-groups';

/**
 * Refresh: forgets the cached reads behind these page queries (their names,
 * e.g. ["users"]), so the refetch that follows reads the database. Other
 * pages keep their cached data. At most 32 names; unknown ones are ignored.
 */
export async function refreshData(names: string[]): Promise<void> {
  await requireAdmin();
  const groups = groupsFor(Array.isArray(names) ? names.slice(0, 32) : []);
  await Promise.all(groups.map((group) => invalidateQueryCache(group)));
}
