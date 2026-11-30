import 'server-only';

import type { UserDataPages, UserDetailPages } from './params';
import {
  getAiCostSummary,
  getDeviceBreakdown,
  getOverview,
  getUser,
  getUserAiUsage,
  getUserData,
} from './queries';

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

/** One user's page: the account, its lists (each paged on its own) and LLM usage. Null = no such user. */
export async function loadUser(id: string, pages: UserDetailPages) {
  const [user, ai] = await Promise.all([getUser(id, pages), getUserAiUsage(id)]);
  return user ? { user, ai } : null;
}
export type UserPageData = NonNullable<Awaited<ReturnType<typeof loadUser>>>;

/** What she shared: answers, profile, memory, journal, moments. Null = no such user. */
export function loadUserData(id: string, pages: UserDataPages) {
  return getUserData(id, pages);
}
export type UserDataPageData = NonNullable<Awaited<ReturnType<typeof loadUserData>>>;
