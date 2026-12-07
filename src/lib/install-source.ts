/**
 * Install source: where a user installed the app from.
 *
 * The backend writes one `user_attribution` row per account (#45), Android
 * only, from the Google Play Install Referrer and Meta's Install Referrer.
 * Its `source` column has three values:
 *
 * - `meta`: Meta's encrypted payload decrypted, so a Meta ad brought her.
 * - `google_play`: the Play referrer had utm_* fields. That includes plain Play
 *   Store installs: Google Play sends `utm_source=google-play&utm_medium=organic`
 *   for someone who found the app in the store, and `(not set)` for both when
 *   it cannot tell (seen on real installs). So the admin splits it on
 *   `utm_medium`: those two are "Play Store (organic)", any other value is a
 *   "Referral link" with its own tags.
 * - `organic`: no usable referrer at all.
 *
 * No row means the app never sent one: iOS (no per-user attribution there:
 * SKAN and AEM are aggregate), "Share usage data" off, a build without a Meta
 * App ID, or an account from before the release.
 *
 * Pure, so it is tested without a database. The SQL lives in queries.ts.
 */

/** What the admin shows and filters on, derived from `source` and `utm_medium`. */
export const INSTALL_CHANNELS = ['meta', 'play_store', 'referral', 'organic'] as const;
export type InstallChannel = (typeof INSTALL_CHANNELS)[number];

/** The users-list filter. `none` = no attribution recorded (all iOS users among them). */
export const INSTALL_CHANNEL_FILTERS = ['all', ...INSTALL_CHANNELS, 'none'] as const;
export type InstallChannelFilter = (typeof INSTALL_CHANNEL_FILTERS)[number];

export const INSTALL_CHANNEL_LABELS: Record<InstallChannel, string> = {
  meta: 'Meta ad',
  play_store: 'Play Store (organic)',
  referral: 'Referral link',
  organic: 'No referrer',
};

export const INSTALL_CHANNEL_DESCRIPTIONS: Record<InstallChannel, string> = {
  meta: 'A Meta ad (Facebook or Instagram) brought her: Meta’s install referrer decrypted.',
  play_store:
    'Installed from the Play Store with no campaign behind it: found it in the store (utm_medium=organic), or Play could not say where from ((not set)).',
  referral:
    'Came through a Play Store link with its own utm_* tags: a website link, a Google Ads campaign, a share.',
  organic: 'The Play Store gave no referrer at all.',
};

/** `utm_medium` values that mean a plain Play Store install, not a tagged link. */
export const PLAY_STORE_MEDIUMS = ['organic', '(not set)'] as const;

/**
 * SQL for the channel of a `user_attribution` row aliased `ua`. Matches
 * `installChannel` below. `ua` is a fixed alias from queries.ts, never input.
 */
export function installChannelSql(alias: string): string {
  const mediums = PLAY_STORE_MEDIUMS.map((m) => `'${m}'`).join(', ');
  return `case
    when ${alias}.source is null then null
    when ${alias}.source = 'meta' then 'meta'
    when ${alias}.source = 'google_play'
      and lower(coalesce(${alias}.utm ->> 'utm_medium', '')) in (${mediums}) then 'play_store'
    when ${alias}.source = 'google_play' then 'referral'
    else 'organic'
  end`;
}

/** The channel for a row's `source` and `utm_medium`; null when there is no row. */
export function installChannel(
  source: string | null | undefined,
  utmMedium: string | null | undefined,
): InstallChannel | null {
  if (!source) return null;
  if (source === 'meta') return 'meta';
  if (source === 'google_play') {
    const medium = (utmMedium ?? '').toLowerCase();
    return (PLAY_STORE_MEDIUMS as readonly string[]).includes(medium) ? 'play_store' : 'referral';
  }
  return 'organic';
}

export function isInstallChannel(value: unknown): value is InstallChannel {
  return typeof value === 'string' && (INSTALL_CHANNELS as readonly string[]).includes(value);
}

/**
 * The label for a user with this channel and platform. Without a channel, an
 * iOS user is "App Store" (the only store, but the source behind it isn't
 * tracked) and anyone else is "Not recorded".
 */
export function installSourceLabel(
  channel: string | null | undefined,
  platform: string | null | undefined,
): string {
  if (isInstallChannel(channel)) return INSTALL_CHANNEL_LABELS[channel];
  if (platform === 'ios') return 'App Store · not tracked';
  return 'Not recorded';
}

/** Why there is no channel, for a tooltip or an empty state. */
export function noInstallSourceReason(platform: string | null | undefined): string {
  if (platform === 'ios') {
    return 'iOS has no per-user install attribution (Apple’s SKAN and AEM are aggregate), so only the Ads page has iOS numbers.';
  }
  return 'The app never sent an install referrer: “Share usage data” was off, the build had no Meta App ID, or she signed up before install attribution was released.';
}

/**
 * Which app or site she came from: Facebook, Instagram, TikTok, …
 *
 * - A Meta install names its app in `meta_source_app` (the package that
 *   answered Meta's install referrer).
 * - Anything else is read from the Play referrer's `utm_source`. TikTok, for
 *   one, has no install referrer of its own: a TikTok install shows up only
 *   when the ad's Play Store link carries `utm_source=tiktok`.
 */
export const INSTALL_APPS = [
  'facebook',
  'instagram',
  'messenger',
  'meta_other',
  'tiktok',
  'youtube',
  'google',
  'other_link',
  'play_store',
  'direct',
] as const;
export type InstallApp = (typeof INSTALL_APPS)[number];

/** The users-list filter. `none` = no attribution recorded (every iOS user among them). */
export const INSTALL_APP_FILTERS = ['all', ...INSTALL_APPS, 'none'] as const;
export type InstallAppFilter = (typeof INSTALL_APP_FILTERS)[number];

export const INSTALL_APP_LABELS: Record<InstallApp, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  messenger: 'Messenger',
  meta_other: 'Meta (app unknown)',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  google: 'Google',
  other_link: 'Other link',
  play_store: 'Play Store',
  direct: 'Direct',
};

export function isInstallApp(value: unknown): value is InstallApp {
  return typeof value === 'string' && (INSTALL_APPS as readonly string[]).includes(value);
}

/**
 * SQL for the app of a `user_attribution` row aliased `ua`. Matches
 * `installApp` below. The alias is fixed in queries.ts, never input.
 */
export function installAppSql(alias: string): string {
  const app = `lower(coalesce(${alias}.meta_source_app, ''))`;
  const utm = `lower(coalesce(${alias}.utm ->> 'utm_source', ''))`;
  return `case ${installChannelSql(alias)}
    when 'meta' then case
      when ${app} like 'com.instagram.%' then 'instagram'
      when ${app} = 'com.facebook.orca' then 'messenger'
      when ${app} like 'com.facebook.%' then 'facebook'
      else 'meta_other' end
    when 'referral' then case
      when ${utm} like '%tiktok%' or ${utm} in ('tt', 'tik_tok') then 'tiktok'
      when ${utm} like '%instagram%' or ${utm} = 'ig' then 'instagram'
      when ${utm} like '%facebook%' or ${utm} in ('fb', 'meta') then 'facebook'
      when ${utm} like '%youtube%' or ${utm} = 'yt' then 'youtube'
      when ${utm} like 'google%' then 'google'
      else 'other_link' end
    when 'play_store' then 'play_store'
    when 'organic' then 'direct'
  end`;
}

/** The app for a row; null when there is no row. */
export function installApp(row: {
  source: string | null | undefined;
  utm?: Record<string, unknown> | null;
  meta_source_app?: string | null;
}): InstallApp | null {
  const utm = row.utm ?? {};
  const channel = installChannel(
    row.source,
    typeof utm.utm_medium === 'string' ? utm.utm_medium : null,
  );
  switch (channel) {
    case null:
      return null;
    case 'play_store':
      return 'play_store';
    case 'organic':
      return 'direct';
    case 'meta':
      return metaApp(row.meta_source_app);
    default:
      return referralApp(typeof utm.utm_source === 'string' ? utm.utm_source : '');
  }
}

/** The Meta app from the package that answered Meta's install referrer. */
function metaApp(packageName: string | null | undefined): InstallApp {
  const app = (packageName ?? '').toLowerCase();
  if (app.startsWith('com.instagram.')) return 'instagram';
  if (app === 'com.facebook.orca') return 'messenger';
  if (app.startsWith('com.facebook.')) return 'facebook';
  return 'meta_other';
}

/** The app or site a referral link's `utm_source` names. */
function referralApp(utmSource: string): InstallApp {
  const source = utmSource.toLowerCase();
  if (source.includes('tiktok') || source === 'tt' || source === 'tik_tok') return 'tiktok';
  if (source.includes('instagram') || source === 'ig') return 'instagram';
  if (source.includes('facebook') || source === 'fb' || source === 'meta') return 'facebook';
  if (source.includes('youtube') || source === 'yt') return 'youtube';
  if (source.startsWith('google')) return 'google';
  return 'other_link';
}

/** Meta's `is_ct`: a click or only a view of the ad. Null when Meta did not say. */
export function adInteractionLabel(isClickThrough: boolean | null | undefined): string | null {
  if (isClickThrough === null || isClickThrough === undefined) return null;
  return isClickThrough ? 'Clicked the ad' : 'Saw the ad (view-through)';
}

const META_APPS: Record<string, string> = {
  'com.facebook.katana': 'Facebook',
  'com.facebook.lite': 'Facebook Lite',
  'com.instagram.android': 'Instagram',
  'com.instagram.lite': 'Instagram Lite',
  'com.facebook.orca': 'Messenger',
};

/** "Instagram" for `com.instagram.android`; the package name for anything unknown. */
export function metaAppLabel(packageName: string | null | undefined): string | null {
  if (!packageName) return null;
  return META_APPS[packageName] ?? packageName;
}

/** "google / cpc", "google-play / organic": the utm source and medium that are present. */
export function utmLabel(utm: Record<string, unknown> | null | undefined): string | null {
  if (!utm) return null;
  const parts = [utm.utm_source, utm.utm_medium].filter(
    (v): v is string => typeof v === 'string' && v.length > 0,
  );
  return parts.length ? parts.join(' / ') : null;
}

// ---------------------------------------------------------------------------
// Self-reported: "How did you find Aura?" in onboarding (`q-heard-from`)
// ---------------------------------------------------------------------------

/**
 * Her own answer to "How did you find Aura?", asked once in onboarding and
 * stored in `onboarding_answers` as one of these keys. Unlike the referrer
 * above it exists on iOS too. Mirrors HeardFromKey in the app's copy.
 */
export const HEARD_FROM = [
  'instagram',
  'facebook',
  'tiktok',
  'youtube',
  'google',
  'app_store',
  'friend',
  'other',
] as const;
export type HeardFrom = (typeof HEARD_FROM)[number];

/** The users-list filter. `none` = not answered (onboarded before the question, or not yet). */
export const HEARD_FROM_FILTERS = ['all', ...HEARD_FROM, 'none'] as const;
export type HeardFromFilter = (typeof HEARD_FROM_FILTERS)[number];

export const HEARD_FROM_LABELS: Record<HeardFrom, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  google: 'Google search',
  app_store: 'App / Play Store',
  friend: 'Friend or family',
  other: 'Somewhere else',
};

export function isHeardFrom(value: unknown): value is HeardFrom {
  return typeof value === 'string' && (HEARD_FROM as readonly string[]).includes(value);
}

/**
 * SQL for her latest answer, as text, for the user aliased `u`. A fixed alias
 * from queries.ts, never input.
 */
export function heardFromSql(userAlias: string): string {
  return `(select oa.answer #>> '{}'
     from public.onboarding_answers oa
    where oa.user_id = ${userAlias}.id and oa.screen_id = 'q-heard-from' and not oa.skipped
    order by oa.created_at desc
    limit 1)`;
}
