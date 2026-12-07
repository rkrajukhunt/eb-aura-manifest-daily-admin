/**
 * One answer to "where did this user come from?": Facebook, Instagram, TikTok, …
 *
 * Two inputs, best first:
 * 1. The install referrer (`user_attribution`, Android only), when it names a
 *    specific app: a Meta ad from Facebook / Instagram / Messenger, or a tagged
 *    link from TikTok, YouTube, Google. This is measured, so it wins.
 * 2. Her own answer to "How did you find Aura?" in onboarding (iOS and Android).
 *    A plain Play Store install often started on Instagram or TikTok, so her
 *    answer beats a referrer that only says "Play Store" or "no referrer".
 * 3. Otherwise a Play Store / direct referrer reads as "App / Play Store", an
 *    untagged link as "Somewhere else", and nothing at all as null.
 *
 * Pure, so it is tested without a database. `userSourceSql` must match `userSource`.
 */
import { isHeardFrom, type HeardFrom } from './install-source.ts';

export const USER_SOURCES = [
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'google',
  'meta_other',
  'store',
  'friend',
  'other',
] as const;
export type UserSource = (typeof USER_SOURCES)[number];

/** The users-list filter. `none` = unknown: no referrer and no answer. */
export const USER_SOURCE_FILTERS = ['all', ...USER_SOURCES, 'none'] as const;
export type UserSourceFilter = (typeof USER_SOURCE_FILTERS)[number];

export const USER_SOURCE_LABELS: Record<UserSource, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  google: 'Google',
  meta_other: 'Meta (other placement)',
  store: 'App / Play Store',
  friend: 'Friend or family',
  other: 'Somewhere else',
};

/** How the source was known. */
export type UserSourceBasis = 'referrer' | 'answer';

export function isUserSource(value: unknown): value is UserSource {
  return typeof value === 'string' && (USER_SOURCES as readonly string[]).includes(value);
}

/** Referrer apps (`InstallApp`) specific enough to win over her answer. */
const REFERRER_SOURCE: Record<string, UserSource> = {
  facebook: 'facebook',
  messenger: 'facebook',
  instagram: 'instagram',
  meta_other: 'meta_other',
  tiktok: 'tiktok',
  youtube: 'youtube',
  google: 'google',
};

/** Her onboarding answer (`HeardFrom`) → source. */
const ANSWER_SOURCE: Record<HeardFrom, UserSource> = {
  instagram: 'instagram',
  facebook: 'facebook',
  tiktok: 'tiktok',
  youtube: 'youtube',
  google: 'google',
  app_store: 'store',
  friend: 'friend',
  other: 'other',
};

/** Referrer apps that say only "the store" or "a link": used when she gave no answer. */
const FALLBACK_SOURCE: Record<string, UserSource> = {
  play_store: 'store',
  direct: 'store',
  other_link: 'other',
};

export function userSource(
  installApp: string | null | undefined,
  heardFrom: string | null | undefined,
): { source: UserSource; basis: UserSourceBasis } | null {
  const fromReferrer = installApp ? REFERRER_SOURCE[installApp] : undefined;
  if (fromReferrer) return { source: fromReferrer, basis: 'referrer' };
  if (isHeardFrom(heardFrom)) return { source: ANSWER_SOURCE[heardFrom], basis: 'answer' };
  const fallback = installApp ? FALLBACK_SOURCE[installApp] : undefined;
  return fallback ? { source: fallback, basis: 'referrer' } : null;
}

function caseSql(expr: string, map: Record<string, UserSource>): string {
  return Object.entries(map)
    .map(([from, to]) => `when ${expr} = '${from}' then '${to}'`)
    .join(' ');
}

/**
 * SQL for `userSource(...).source`. Both arguments are SQL expressions built in
 * queries.ts (the referrer app and the onboarding answer), never input.
 */
export function userSourceSql(installAppExpr: string, heardFromExpr: string): string {
  return `case
    ${caseSql(installAppExpr, REFERRER_SOURCE)}
    ${caseSql(heardFromExpr, ANSWER_SOURCE)}
    ${caseSql(installAppExpr, FALLBACK_SOURCE)}
  end`;
}
