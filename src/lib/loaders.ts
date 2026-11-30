import 'server-only';

import { getAiCostSummary, getDeviceBreakdown, getOverview } from './queries';

/**
 * One loader per page: what its Server Component prefetches and what its GET
 * Route Handler returns, so the first paint and every later refetch carry the
 * same shape under the same query key.
 */

export async function loadOverview() {
  const [overview, devices, aiCost] = await Promise.all([
    getOverview(),
    getDeviceBreakdown(),
    getAiCostSummary(),
  ]);
  return { overview, devices, aiCost };
}
export type OverviewData = Awaited<ReturnType<typeof loadOverview>>;
