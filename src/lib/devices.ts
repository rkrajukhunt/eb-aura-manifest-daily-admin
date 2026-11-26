/**
 * Device info helpers (GitHub #30). The app records one `user_devices` row per
 * install (#29): platform, model, OS, app version and build, locale, push
 * permission. Device facts only — nothing she wrote.
 *
 * Pure, so they are tested without a database; the SQL lives in queries.ts.
 */

export const DEVICE_PLATFORMS = ['ios', 'android'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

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
