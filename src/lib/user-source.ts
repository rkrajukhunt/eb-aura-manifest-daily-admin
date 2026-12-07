/**
 * One answer to "where did this user come from?": Facebook, Instagram, TikTok, …
 *
 * From the install referrer only (`user_attribution`, Android): a Meta ad
 * (Facebook / Instagram / Messenger), or a download link `/go/<source>` whose
 * Play Store referrer carries `utm_source=<source>` (the backend's
 * DownloadLinkController). Nobody is asked anything.
 *
 * iOS passes no referrer, so iOS users stay unknown here; the admin counts their
 * link taps per source instead (`link_clicks`).
 *
 * Pure, so it is tested without a database. `userSourceSql` must match `userSource`.
 */

export const USER_SOURCES = [
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'google',
  'meta_other',
  'other_link',
  'store',
] as const;
export type UserSource = (typeof USER_SOURCES)[number];

/** The users-list filter. `none` = unknown: no referrer (every iOS user among them). */
export const USER_SOURCE_FILTERS = ['all', ...USER_SOURCES, 'none'] as const;
export type UserSourceFilter = (typeof USER_SOURCE_FILTERS)[number];

export const USER_SOURCE_LABELS: Record<UserSource, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  google: 'Google',
  meta_other: 'Meta (other placement)',
  other_link: 'Other link',
  store: 'Play Store (no link)',
};

export function isUserSource(value: unknown): value is UserSource {
  return typeof value === 'string' && (USER_SOURCES as readonly string[]).includes(value);
}

/** Referrer app (`InstallApp`) → source. */
const REFERRER_SOURCE: Record<string, UserSource> = {
  facebook: 'facebook',
  messenger: 'facebook',
  instagram: 'instagram',
  meta_other: 'meta_other',
  tiktok: 'tiktok',
  youtube: 'youtube',
  google: 'google',
  other_link: 'other_link',
  play_store: 'store',
  direct: 'store',
};

export function userSource(installApp: string | null | undefined): UserSource | null {
  return (installApp && REFERRER_SOURCE[installApp]) || null;
}

/** SQL for `userSource`. The argument is an SQL expression built in queries.ts, never input. */
export function userSourceSql(installAppExpr: string): string {
  const whens = Object.entries(REFERRER_SOURCE)
    .map(([from, to]) => `when ${installAppExpr} = '${from}' then '${to}'`)
    .join(' ');
  return `case ${whens} end`;
}
