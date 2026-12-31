import 'server-only';

import {
  AdminApiError,
  adminApiHost,
  adminApiState,
  getRefundQuotes,
  listTestUsers,
} from './admin-api';
import { inrPerUsd, type AdsRange } from './ads';
import { getAds } from './ads-queries';
import type { AiUsageParams } from './ai-usage';
import type { RefundCardData } from './refunds';
import type { SupportParams, UserDataPages, UserDetailPages } from './params';
import {
  getAiCostSummary,
  getAiUsage,
  getAppConfigs,
  getAdminActions,
  getAppSwitches,
  getTtsUsage,
  getDeviceBreakdown,
  getLinkClicks,
  getUserSources,
  getInstallCountries,
  getOverview,
  getSupportMessages,
  getWebSupportMessages,
  getUser,
  getUserAiUsage,
  getUserVoiceUsage,
  getUserData,
} from './queries';
import {
  CANDIDATE_PAGE_SIZE,
  problemFrom,
  type CandidateList,
  type SetupProblem,
  type TestUserParams,
} from './test-users';

/**
 * One loader per page: what its Server Component prefetches and what its GET
 * Route Handler returns, so the first paint and every later refetch carry the
 * same shape under the same query key.
 */

export async function loadOverview() {
  const [overview, devices, aiCost, installCountries, userSources, linkClicks] = await Promise.all([
    getOverview(),
    getDeviceBreakdown(),
    getAiCostSummary(),
    getInstallCountries(),
    getUserSources(),
    getLinkClicks(),
  ]);
  return { overview, devices, aiCost, installCountries, userSources, linkClicks };
}
export type OverviewData = Awaited<ReturnType<typeof loadOverview>>;

/** One user's page: the account, its lists (each paged on its own) and LLM usage. Null = no such user. */
export async function loadUser(id: string, pages: UserDetailPages) {
  const [user, ai, voice] = await Promise.all([
    getUser(id, pages),
    getUserAiUsage(id),
    getUserVoiceUsage(id),
  ]);
  return user ? { user, ai, voice } : null;
}
export type UserPageData = NonNullable<Awaited<ReturnType<typeof loadUser>>>;

/** The refund card. A backend problem becomes a sentence: the rest of the page still works. */
export async function loadRefundQuotes(id: string): Promise<RefundCardData> {
  try {
    return { ok: true, data: await getRefundQuotes(id) };
  } catch (error) {
    if (error instanceof AdminApiError) return { ok: false, message: error.message };
    throw error;
  }
}

/** What she shared: answers, profile, memory, journal, moments. Null = no such user. */
export function loadUserData(id: string, pages: UserDataPages) {
  return getUserData(id, pages);
}
export type UserDataPageData = NonNullable<Awaited<ReturnType<typeof loadUserData>>>;

/** LLM spend (llm_usage) and voice usage (voice_usage) for the same days and filters. */
export async function loadAiUsage(params: AiUsageParams) {
  const [llm, tts] = await Promise.all([getAiUsage(params), getTtsUsage(params)]);
  return { llm, tts };
}
export type AiUsagePageData = Awaited<ReturnType<typeof loadAiUsage>>;

/** One support inbox: the app's (null = table not there yet) or the website's. */
export async function loadSupport(params: SupportParams) {
  return params.source === 'web'
    ? { source: 'web' as const, web: await getWebSupportMessages(params) }
    : { source: 'app' as const, app: await getSupportMessages(params) };
}
export type SupportPageData = Awaited<ReturnType<typeof loadSupport>>;

/** The Ads page, with the stated INR-per-USD rate its blended ROAS uses (a server setting). */
export async function loadAds(range: AdsRange) {
  const data = await getAds(range);
  return { ...data, inrPerUsd: inrPerUsd(process.env.ADS_INR_PER_USD) };
}
export type AdsPageData = Awaited<ReturnType<typeof loadAds>>;

/** App versions & switches: both platforms' rows, the kill switches and their log. */
export async function loadAppConfig() {
  const [configs, switches] = await Promise.all([getAppConfigs(), getAppSwitches()]);
  return { configs, switches };
}
export type AppConfigPageData = Awaited<ReturnType<typeof loadAppConfig>>;

/**
 * Test users: one page of candidates from the backend's admin API, or why it
 * can't be reached (with the setup step to do now), and the audit log.
 */
export async function loadTestUsers(params: TestUserParams) {
  const api = adminApiState();
  let list: CandidateList | null = null;
  let problem: SetupProblem | null = api.ok ? null : api.unset ? 'unset' : 'invalid';
  let detail: string | null = null;
  if (api.ok) {
    try {
      list = await listTestUsers(
        params.filter,
        CANDIDATE_PAGE_SIZE,
        (params.page - 1) * CANDIDATE_PAGE_SIZE,
      );
    } catch (error) {
      problem = error instanceof AdminApiError ? problemFrom(error.status, error.reason) : 'other';
      detail = error instanceof AdminApiError ? error.message : null;
    }
  }
  const audit = await getAdminActions().catch(() => null);
  return {
    apiReady: api.ok,
    list,
    problem,
    detail,
    apiProblems: api.ok ? [] : api.problems,
    host: adminApiHost(),
    audit,
  };
}
export type TestUsersPageData = Awaited<ReturnType<typeof loadTestUsers>>;
