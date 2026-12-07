import { isActionKey, type ActionKey } from './activity.ts';
import { normalizeVersion, PLATFORM_FILTERS, type PlatformFilter } from './devices.ts';
import {
  HEARD_FROM_FILTERS,
  type HeardFromFilter,
  INSTALL_APP_FILTERS,
  INSTALL_CHANNEL_FILTERS,
  type InstallAppFilter,
  type InstallChannelFilter,
} from './install-source.ts';
import { parseCountryFilter, type CountryFilter } from './location.ts';
import { PLAN_STATUSES, type PlanStatus } from './plan.ts';
import { USER_SOURCE_FILTERS, type UserSourceFilter } from './user-source.ts';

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

/** Rows to skip for a 1-based page. */
export function pageOffset(page: number, pageSize: number = PAGE_SIZE): number {
  return (page - 1) * pageSize;
}

export interface PageRange {
  /** 1-based index of the first row shown; 0 when there are no rows. */
  from: number;
  /** 1-based index of the last row shown. */
  to: number;
  /** Number of pages, at least 1. */
  pages: number;
  /** The page points past the last row (a stale or hand-edited URL). */
  pastEnd: boolean;
}

/** What "Showing X–Y of Z" says for a page. */
export function pageRange(page: number, total: number, pageSize: number = PAGE_SIZE): PageRange {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const pastEnd = total > 0 && page > pages;
  return {
    from: total === 0 || pastEnd ? 0 : pageOffset(page, pageSize) + 1,
    to: pastEnd ? 0 : Math.min(total, page * pageSize),
    pages,
    pastEnd,
  };
}

/**
 * One page param per list, so paging one list on a page doesn't reset the
 * others (#64). `?timeline=2&jobs=3` → { timeline: 2, jobs: 3, ... }.
 */
function listPages<K extends string>(raw: RawSearchParams, keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, pageNumber(first(raw[key]))])) as Record<
    K,
    number
  >;
}

// --- One user (#64) ------------------------------------------------------------

/** The paginated lists on `/users/[id]`; each key is also its URL param. */
export const USER_DETAIL_LISTS = ['timeline', 'jobs', 'sessions', 'devices'] as const;
export type UserDetailList = (typeof USER_DETAIL_LISTS)[number];
export type UserDetailPages = Record<UserDetailList, number>;

export function parseUserDetailParams(raw: RawSearchParams): UserDetailPages {
  return listPages(raw, USER_DETAIL_LISTS);
}

/** The paginated lists on `/users/[id]/data`; each key is also its URL param. */
export const USER_DATA_LISTS = [
  'answers',
  'memories',
  'gratitude',
  'affirmations',
  'moments',
] as const;
export type UserDataList = (typeof USER_DATA_LISTS)[number];
export type UserDataPages = Record<UserDataList, number>;

export function parseUserDataParams(raw: RawSearchParams): UserDataPages {
  return listPages(raw, USER_DATA_LISTS);
}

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
  /** Where she installed from (`user_attribution`); `none` = not recorded, every iOS user among them. */
  source: InstallChannelFilter;
  /** The app or site she came from (Facebook, Instagram, TikTok, …); `none` = not recorded. */
  app: InstallAppFilter;
  /** ISO country she installed in (from the device timezone, location.ts); `none` = unknown. */
  country: CountryFilter;
  /** Her answer to "How did you find Aura?"; `none` = not answered. */
  heard: HeardFromFilter;
  /** Where she came from, referrer or her answer (user-source.ts); `none` = unknown. */
  from: UserSourceFilter;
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
    source: oneOf(first(raw.source), INSTALL_CHANNEL_FILTERS, 'all'),
    app: oneOf(first(raw.app), INSTALL_APP_FILTERS, 'all'),
    country: parseCountryFilter(first(raw.country)),
    heard: oneOf(first(raw.heard), HEARD_FROM_FILTERS, 'all'),
    from: oneOf(first(raw.from), USER_SOURCE_FILTERS, 'all'),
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
