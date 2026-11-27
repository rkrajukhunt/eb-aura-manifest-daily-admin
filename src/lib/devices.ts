/**
 * Device info helpers (GitHub #30). The app records one `user_devices` row per
 * install (#29): platform, model, OS, app version and build, locale, push
 * permission. Device facts only — nothing she wrote.
 *
 * Pure, so they are tested without a database; the SQL lives in queries.ts.
 */

export const DEVICE_PLATFORMS = ['ios', 'android'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

/** The users-list platform filter. `none` = no device recorded yet. */
export const PLATFORM_FILTERS = ['all', ...DEVICE_PLATFORMS, 'none'] as const;
export type PlatformFilter = (typeof PLATFORM_FILTERS)[number];

export const PLATFORM_LABELS: Record<DevicePlatform, string> = {
  ios: 'iOS',
  android: 'Android',
};

export function platformLabel(platform: string | null | undefined): string {
  return platform && platform in PLATFORM_LABELS
    ? PLATFORM_LABELS[platform as DevicePlatform]
    : '—';
}

const VERSION = /^\d{1,6}(\.\d{1,6}){0,3}$/;

/** "1.0.5" for a usable version filter value, null for anything else. */
export function normalizeVersion(value: string | null | undefined): string | null {
  const v = (value ?? '').trim().replace(/^v/i, '');
  return VERSION.test(v) ? v : null;
}

/** Numeric, part by part: 1.0.10 > 1.0.9, and 1.2 equals 1.2.0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * SQL for a version string as a numeric array, so Postgres compares versions
 * the way `compareVersions` does ("1.0.10" > "1.0.9"). Trailing ".0" parts are
 * dropped so 1.2 and 1.2.0 compare equal. `expr` is a fixed column reference
 * from queries.ts, never user input.
 */
export function versionArraySql(expr: string): string {
  return `coalesce((
    select array_agg(p.n order by p.o)
    from (
      select coalesce(nullif(x, ''), '0')::numeric as n, o
      from unnest(string_to_array(regexp_replace(coalesce(${expr}, ''), '[^0-9.]', '', 'g'), '.'))
        with ordinality as t(x, o)
    ) p
    where p.o <= (
      select coalesce(max(o2), 0)
      from unnest(string_to_array(regexp_replace(coalesce(${expr}, ''), '[^0-9.]', '', 'g'), '.'))
        with ordinality as t2(x2, o2)
      where coalesce(nullif(x2, ''), '0')::numeric <> 0
    )
  ), '{}'::numeric[])`;
}

/** "1.0.5 (42)", "1.0.5", or "—". */
export function appVersionLabel(version: string | null, build: string | null): string {
  if (!version) return build ? `build ${build}` : '—';
  return build ? `${version} (${build})` : version;
}

/** "iPhone 13 · iOS 18.1", falling back to whatever is known. */
export function deviceLabel(device: {
  platform: string | null;
  device_model: string | null;
  os_name: string | null;
  os_version: string | null;
}): string {
  const model = device.device_model ?? platformLabel(device.platform);
  const os = [device.os_name ?? platformLabel(device.platform), device.os_version]
    .filter((part) => part && part !== '—')
    .join(' ');
  return os && os !== model ? `${model} · ${os}` : model;
}

const PUSH_LABELS: Record<string, string> = {
  granted: 'Allowed',
  denied: 'Denied',
  undetermined: 'Not asked yet',
};

export function pushPermissionLabel(value: string | null): string {
  return value ? (PUSH_LABELS[value] ?? value) : '—';
}

/**
 * The install she was most likely on at `at` (e.g. when a job was made): of the
 * installs she had already signed in on by then, the one seen most recently.
 * Falls back to the newest install when none existed yet (the device was
 * recorded after the job). Approximate on purpose: a row holds the install's
 * current app version, not the version it had at `at`.
 * (From feat/30-admin-device-info.)
 */
export function deviceAt<T extends { first_seen_at: string; last_seen_at: string }>(
  devices: readonly T[],
  at: string,
): T | null {
  if (devices.length === 0) return null;
  const when = Date.parse(at);
  const byLastSeen = [...devices].sort(
    (a, b) => Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at),
  );
  return byLastSeen.find((d) => Date.parse(d.first_seen_at) <= when) ?? byLastSeen[0] ?? null;
}

/**
 * Keeps the `limit` largest rows and folds the rest into one "Other" row, so a
 * long tail of OS builds doesn't push the chart off the card.
 * (From feat/30-admin-device-info.)
 */
export function topWithOther<T extends { value: string | null; users: number }>(
  rows: readonly T[],
  limit: number,
): { value: string | null; users: number }[] {
  const sorted = [...rows].sort((a, b) => b.users - a.users);
  if (sorted.length <= limit) return sorted;
  const head = sorted.slice(0, limit);
  const rest = sorted.slice(limit).reduce((sum, row) => sum + row.users, 0);
  return [...head, { value: 'Other', users: rest }];
}

/** An install not seen for this long is flagged "probably uninstalled" (#55). */
export const STALE_DEVICE_DAYS = 30;

export type DeviceStatus =
  /** Her most recently seen install, still signed in and seen lately. */
  | { kind: 'current' }
  /** She signed out on it (the app called `mark_device_signed_out`). */
  | { kind: 'signed_out' }
  /**
   * Still looks signed in, but uninstalling never tells us: a newer install on
   * the same phone model replaced it, or it hasn't been seen for weeks.
   */
  | { kind: 'probably_uninstalled'; reason: 'replaced' | 'stale' }
  /** An older install still in use, e.g. a second phone or a tablet. */
  | { kind: 'other' };

/**
 * What an install's row means for support (#55). A reinstall makes a new
 * install id, and an uninstall is never reported, so the old row would
 * otherwise look like a second signed-in phone forever.
 *
 * `seen_rank` is the install's place among ALL her installs by last seen
 * (1 = newest), and `replaced` whether she has a newer install on the same
 * platform and model; both come from the SQL, so they hold across pages.
 */
export function deviceStatus(
  device: {
    signed_out_at: string | null;
    last_seen_at: string;
    seen_rank: number;
    replaced: boolean;
  },
  now: number,
  staleDays: number = STALE_DEVICE_DAYS,
): DeviceStatus {
  if (device.signed_out_at) return { kind: 'signed_out' };
  if (device.replaced) return { kind: 'probably_uninstalled', reason: 'replaced' };
  const seen = Date.parse(device.last_seen_at);
  if (Number.isFinite(seen) && now - seen > staleDays * 24 * 60 * 60 * 1000) {
    return { kind: 'probably_uninstalled', reason: 'stale' };
  }
  return device.seen_rank === 1 ? { kind: 'current' } : { kind: 'other' };
}
