import { isActionKey, type ActionKey } from './activity.ts';
import { normalizeVersion, PLATFORM_FILTERS, type PlatformFilter } from './devices.ts';
import { PLAN_STATUSES, type PlanStatus } from './plan.ts';

/**
 * URL search params → validated filters. Everything the list and feed pages
 * filter on arrives through the URL (so a view can be bookmarked or shared
 * with a teammate), and anything unrecognised falls back to the default rather
 * than erroring.
 */

export type RawSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return value !== undefined && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function pageNumber(value: string | undefined): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
}

export const PAGE_SIZE = 50;

// --- Users list --------------------------------------------------------------

export const ACTIVE_WINDOWS = ['all', '24h', '7d', '30d', 'dormant'] as const;
export type ActiveWindow = (typeof ACTIVE_WINDOWS)[number];

export const ACTIVE_WINDOW_LABELS: Record<ActiveWindow, string> = {
  all: 'Any time',
  '24h': 'Active in last 24 hours',
  '7d': 'Active in last 7 days',
  '30d': 'Active in last 30 days',
  dormant: 'Inactive for 30+ days',
};

export const ONBOARDING_FILTERS = ['all', 'complete', 'incomplete'] as const;
export type OnboardingFilter = (typeof ONBOARDING_FILTERS)[number];

export const USER_SORTS = ['last_active', 'newest', 'oldest', 'name', 'app_version'] as const;
export type UserSort = (typeof USER_SORTS)[number];

export const USER_SORT_LABELS: Record<UserSort, string> = {
  last_active: 'Last active',
  newest: 'Newest sign-ups',
  oldest: 'Oldest sign-ups',
  name: 'Name (A–Z)',
  app_version: 'App version (oldest first)',
};

export interface UserListParams {
  q: string;
  active: ActiveWindow;
  plan: PlanStatus | 'all';
  onboarding: OnboardingFilter;
  sort: UserSort;
  /** Platform of her most recent device; `none` = no device recorded yet (#30). */
  platform: PlatformFilter;
  /** Only users whose latest app version is below this one, e.g. "1.0.5" (#30). */
  appBelow: string | null;
  page: number;
}

export function parseUserListParams(raw: RawSearchParams): UserListParams {
  return {
    q: (first(raw.q) ?? '').trim().slice(0, 200),
    active: oneOf(first(raw.active), ACTIVE_WINDOWS, 'all'),
    plan: oneOf(first(raw.plan), ['all', ...PLAN_STATUSES] as const, 'all'),
    onboarding: oneOf(first(raw.onboarding), ONBOARDING_FILTERS, 'all'),
    sort: oneOf(first(raw.sort), USER_SORTS, 'last_active'),
    platform: oneOf(first(raw.platform), PLATFORM_FILTERS, 'all'),
    appBelow: normalizeVersion(first(raw.below)),
    page: pageNumber(first(raw.page)),
  };
}

/** Hours for each "active within" window; `dormant` is "NOT active within 30d". */
export const WINDOW_HOURS = { '1h': 1, '24h': 24, '7d': 24 * 7, '30d': 24 * 30 } as const;

// --- Activity feed -----------------------------------------------------------

export const FEED_WINDOWS = ['1h', '24h', '7d', '30d'] as const;
export type FeedWindow = (typeof FEED_WINDOWS)[number];

export const FEED_WINDOW_LABELS: Record<FeedWindow, string> = {
  '1h': 'Last hour',
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};

export interface FeedParams {
  window: FeedWindow;
  action: ActionKey | 'all';
  includeSystem: boolean;
  page: number;
}

export function parseFeedParams(raw: RawSearchParams): FeedParams {
  const action = first(raw.action);
  return {
    window: oneOf(first(raw.window), FEED_WINDOWS, '24h'),
    action: action !== undefined && isActionKey(action) ? action : 'all',
    includeSystem: first(raw.system) === '1',
    page: pageNumber(first(raw.page)),
  };
}

// --- Support messages ----------------------------------------------------------

/** Which inbox: the app's Support & Connect form, or the website's /support form. */
export type SupportSource = 'app' | 'web';

export interface SupportParams {
  source: SupportSource;
  /** Free-text search over the message, the reply email and the account email (or name). */
  q: string;
  page: number;
}

export function parseSupportParams(raw: RawSearchParams): SupportParams {
  return {
    source: first(raw.source) === 'web' ? 'web' : 'app',
    q: (first(raw.q) ?? '').trim().slice(0, 200),
    page: pageNumber(first(raw.page)),
  };
}

/**
 * Escapes LIKE metacharacters so a search for "50%" or "a_b" matches those
 * characters literally. Used with `ilike $n escape '\'`.
 */
export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** Builds a query string from the current params with some keys replaced. */
export function withParams(
  base: Record<string, string | number | boolean | undefined>,
  changes: Record<string, string | number | boolean | undefined>,
): string {
  const merged = { ...base, ...changes };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value === undefined || value === '' || value === false) continue;
    search.set(key, value === true ? '1' : String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
