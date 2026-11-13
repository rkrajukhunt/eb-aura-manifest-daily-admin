/**
 * App versions (force update) — the rules for editing `public.app_config`.
 *
 * Pure, so they run under `node --test` and in the browser (the form shows the
 * confirmation box live). The database checks the same rules again with its
 * own constraints; this module exists so a mistake gets a clear message here
 * instead of a constraint name.
 *
 *   installed < min_version     → the app is blocked until she updates
 *   installed < latest_version  → the app suggests an update she can put off
 */

export const PLATFORMS = ['ios', 'android'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABELS: Record<Platform, string> = { ios: 'iOS', android: 'Android' };

/** Mirrors the table's `length(message) <= 280` check. */
export const MESSAGE_MAX = 280;

/** One `app_config` row as the page shows it. */
export interface AppConfigRow {
  platform: Platform;
  minVersion: string;
  latestVersion: string;
  storeUrl: string;
  message: string | null;
  updatedAt: string;
  /**
   * `updated_at` exactly as Postgres prints it (microseconds kept). The form
   * sends it back, and the save only applies if the row still has it — so two
   * people editing at once can't silently overwrite each other.
   */
  revision: string;
}

export interface AppConfigInput {
  platform: Platform;
  minVersion: string;
  latestVersion: string;
  storeUrl: string;
  message: string | null;
  revision: string;
}

export type AppConfigField = keyof AppConfigInput | 'confirmRaise';

export type ParseResult =
  | { ok: true; value: AppConfigInput }
  | { ok: false; errors: Partial<Record<AppConfigField, string>> };

const VERSION = /^\d+(\.\d+){0,2}$/;

function parts(version: string): number[] | null {
  if (!VERSION.test(version)) return null;
  const nums = version.split('.').map(Number);
  while (nums.length < 3) nums.push(0);
  return nums;
}

/** Part by part, as numbers (1.0.10 > 1.0.9). Null when either side is not dotted numbers. */
export function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
  const pa = parts(a);
  const pb = parts(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/** True when `next` would block builds that `saved` lets through. */
export function raisesMinimum(saved: string, next: string): boolean {
  return compareVersions(next, saved) === 1;
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

interface FormLike {
  get(name: string): unknown;
}

function text(form: FormLike, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Validates the edit form. `savedMinVersion` is the minimum currently in the
 * database (read on the server, never taken from the form): raising it locks
 * people out, so that needs the explicit `confirmRaise` box.
 */
export function parseAppConfigForm(form: FormLike, savedMinVersion: string): ParseResult {
  const errors: Partial<Record<AppConfigField, string>> = {};

  const platform = text(form, 'platform');
  if (!(PLATFORMS as readonly string[]).includes(platform)) errors.platform = 'Unknown platform.';

  const minVersion = text(form, 'minVersion');
  const latestVersion = text(form, 'latestVersion');
  if (!VERSION.test(minVersion)) errors.minVersion = 'Use numbers and dots, like 1.0.6.';
  if (!VERSION.test(latestVersion)) errors.latestVersion = 'Use numbers and dots, like 1.0.6.';
  if (
    !errors.minVersion &&
    !errors.latestVersion &&
    compareVersions(minVersion, latestVersion) === 1
  ) {
    errors.minVersion = 'The minimum can’t be above the latest version.';
  }

  const storeUrl = text(form, 'storeUrl');
  if (!isHttpsUrl(storeUrl) || storeUrl.length > 500) {
    errors.storeUrl = 'Use the https:// store link (it opens the store app on the phone).';
  }

  const rawMessage = text(form, 'message');
  if (rawMessage.length > MESSAGE_MAX) {
    errors.message = `Keep it to ${MESSAGE_MAX} characters (now ${rawMessage.length}).`;
  }

  const revision = text(form, 'revision');
  if (!revision) errors.platform ??= 'Reload the page and try again.';

  if (
    !errors.minVersion &&
    raisesMinimum(savedMinVersion, minVersion) &&
    form.get('confirmRaise') !== 'on'
  ) {
    errors.confirmRaise = `Tick the box to confirm: every build below ${minVersion} will be blocked.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      platform: platform as Platform,
      minVersion,
      latestVersion,
      storeUrl,
      message: rawMessage === '' ? null : rawMessage,
      revision,
    },
  };
}
