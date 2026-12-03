'use server';

import { AdminApiError, syncAds } from '@/lib/admin-api';
import { requireAdmin } from '@/lib/auth';

/**
 * The Ads page's "Sync now": asks the backend to pull Meta Insights and
 * RevenueCat metrics at once instead of waiting for its crons. The backend
 * holds the Meta token; this page never sees it.
 */
export type AdsSyncActionResult = { ok: true; message: string } | { ok: false; message: string };

function part(label: string, rows: number | null): string {
  if (rows === null) return `${label}: already syncing`;
  return `${label}: ${rows} ${rows === 1 ? 'row' : 'rows'}`;
}

export async function syncAdsAction(): Promise<AdsSyncActionResult> {
  await requireAdmin();
  try {
    const result = await syncAds();
    return {
      ok: true,
      message: `Synced. ${part('Meta', result.metaRows)} · ${part('RevenueCat', result.revenueCatRows)}`,
    };
  } catch (error) {
    if (error instanceof AdminApiError) return { ok: false, message: error.message };
    console.error('[admin/ads] sync failed:', (error as Error).message);
    return { ok: false, message: 'Something went wrong. Check the server log.' };
  }
}
