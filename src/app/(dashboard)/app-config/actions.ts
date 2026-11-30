'use server';

import { parseAppConfigForm, PLATFORM_LABELS, type AppConfigField } from '@/lib/app-config';
import { adminIdentity, requireAdmin } from '@/lib/auth';
import { invalidateQueryCache } from '@/lib/cache';
import { updateAppConfig, updateAppSwitches } from '@/lib/db';
import { getAppConfigs } from '@/lib/queries';
import { ACTOR_MAX, parseSwitchesForm, type SwitchField } from '@/lib/switches';

/** What a save answers: a sentence for the toast, and per-field errors for the form. */
export interface SaveResult<F extends string> {
  ok: boolean;
  message: string;
  errors: Partial<Record<F, string>>;
}

/** The form's values, as the parsers in lib read them (the same names the old form posted). */
export type FormValues = Record<string, string | boolean>;

/** Plain values → the FormData-like `get` the parsers take. Booleans become checkbox values. */
function formLike(values: FormValues) {
  return {
    get(name: string): string | null {
      const value = values[name];
      if (value === undefined || value === false) return null;
      return value === true ? 'on' : value;
    },
  };
}

const fail = <F extends string>(
  message: string,
  errors: Partial<Record<F, string>> = {},
): SaveResult<F> => ({ ok: false, message, errors });

/** Postgres error → a sentence an admin can act on. The raw error stays in the server log. */
function describeDbError(error: unknown, table: 'app_config' | 'app_switches'): string {
  const code = (error as { code?: unknown } | null)?.code;
  switch (code) {
    case '23514': // check_violation
      return table === 'app_config'
        ? 'The database rejected these values. Versions must be numbers and dots, the minimum can’t be above the latest, and the store link must be https.'
        : 'The database rejected these values. Messages must be 280 characters or fewer.';
    case '42501': // insufficient_privilege
    case '25006': // read_only_sql_transaction
      return table === 'app_config'
        ? 'This database login can’t change app versions. Give it the app_config grants in the README (“Read-only role”), or use the main connection string.'
        : 'This database login can’t change the switches. Give it the app_switches grants from the migration, or use the main connection string.';
    case '42P01': // undefined_table
      return `The ${table} table doesn’t exist on this database yet. Deploy the backend so its migration runs.`;
    default:
      return 'The change could not be saved. Check the server log for details.';
  }
}

/**
 * Saves one platform's app versions. The minimum currently in the database is
 * read here, never trusted from the form, because raising it locks people out
 * and needs the explicit confirmation.
 */
export async function saveAppConfig(values: FormValues): Promise<SaveResult<AppConfigField>> {
  await requireAdmin();

  let saved;
  try {
    const configs = await getAppConfigs({ fresh: true });
    if (!configs) return fail(describeDbError({ code: '42P01' }, 'app_config'));
    saved = configs.rows.find((row) => row.platform === values.platform);
  } catch (error) {
    console.error('[admin/app-config] read failed:', (error as Error).message);
    return fail(describeDbError(error, 'app_config'));
  }
  if (!saved) return fail('There is no row for this platform. Reload the page.');

  const parsed = parseAppConfigForm(formLike(values), saved.minVersion);
  if (!parsed.ok) return fail('Fix the highlighted fields and save again.', parsed.errors);
  const next = parsed.value;

  try {
    if ((await updateAppConfig(next)) === 'stale') {
      return fail(
        'Someone changed these values after you opened this page. Reload to see the latest, then try again.',
      );
    }
  } catch (error) {
    console.error('[admin/app-config] write failed:', (error as Error).message);
    return fail(describeDbError(error, 'app_config'));
  }

  // `warn`: the lint allows only warn/error, and a change that can lock users
  // out deserves to stand out in the log anyway.
  console.warn(
    `[admin/app-config] ${next.platform}: min ${saved.minVersion} → ${next.minVersion}, ` +
      `latest ${saved.latestVersion} → ${next.latestVersion} ` +
      `(by ${(await adminIdentity()) ?? 'unknown admin'})`,
  );
  invalidateQueryCache('app-config');
  return {
    ok: true,
    message: `Saved. ${PLATFORM_LABELS[next.platform]} apps pick this up within about a minute.`,
    errors: {},
  };
}

/** Saves the kill switches. The change log records the signed-in admin. */
export async function saveAppSwitches(values: FormValues): Promise<SaveResult<SwitchField>> {
  await requireAdmin();
  const updatedBy = ((await adminIdentity()) ?? 'unknown admin').slice(0, ACTOR_MAX);

  const parsed = parseSwitchesForm(formLike({ ...values, updatedBy }));
  if (!parsed.ok) return fail('Fix the highlighted fields and save again.', parsed.errors);

  try {
    if ((await updateAppSwitches(parsed.value)) === 'stale') {
      return fail(
        'Someone changed the switches after you opened this page. Reload to see the latest, then try again.',
      );
    }
  } catch (error) {
    console.error('[admin/switches] write failed:', (error as Error).message);
    return fail(describeDbError(error, 'app_switches'));
  }

  console.warn(`[admin/switches] changed by ${updatedBy}`);
  invalidateQueryCache('app-switches');
  return {
    ok: true,
    message: 'Saved. The apps and the backend pick this up within about a minute.',
    errors: {},
  };
}
