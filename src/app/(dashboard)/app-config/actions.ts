'use server';

import { revalidatePath } from 'next/cache';

import { parseAppConfigForm, PLATFORM_LABELS, type AppConfigField } from '@/lib/app-config';
import { adminIdentity, requireAdmin } from '@/lib/auth';
import { invalidateQueryCache } from '@/lib/cache';
import { updateAppConfig } from '@/lib/db';
import { getAppConfigs } from '@/lib/queries';

export interface AppConfigFormState {
  status: 'idle' | 'saved' | 'error';
  message: string | null;
  errors: Partial<Record<AppConfigField, string>>;
}

const fail = (message: string, errors: AppConfigFormState['errors'] = {}): AppConfigFormState => ({
  status: 'error',
  message,
  errors,
});

/** Postgres error → a sentence an admin can act on. The raw error stays in the server log. */
function describeDbError(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  switch (code) {
    case '23514': // check_violation
      return 'The database rejected these values. Versions must be numbers and dots, the minimum can’t be above the latest, and the store link must be https.';
    case '42501': // insufficient_privilege
    case '25006': // read_only_sql_transaction
      return 'This database login can’t change app versions. Give it the app_config grants in the README (“Read-only role”), or use the main connection string.';
    case '42P01': // undefined_table
      return 'The app_config table doesn’t exist on this database yet. Deploy the backend so its migration runs.';
    default:
      return 'The change could not be saved. Check the server log for details.';
  }
}

/**
 * Saves one platform's app versions. The minimum currently in the database is
 * read here, never trusted from the form, because raising it locks people out
 * and needs the explicit confirmation.
 */
export async function saveAppConfig(
  _previous: AppConfigFormState,
  formData: FormData,
): Promise<AppConfigFormState> {
  await requireAdmin();

  let saved;
  try {
    const configs = await getAppConfigs({ fresh: true });
    if (!configs) return fail(describeDbError({ code: '42P01' }));
    saved = configs.rows.find((row) => row.platform === formData.get('platform'));
  } catch (error) {
    console.error('[admin/app-config] read failed:', (error as Error).message);
    return fail(describeDbError(error));
  }
  if (!saved) return fail('There is no row for this platform. Reload the page.');

  const parsed = parseAppConfigForm(formData, saved.minVersion);
  if (!parsed.ok) return fail('Fix the highlighted fields and save again.', parsed.errors);
  const next = parsed.value;

  try {
    const result = await updateAppConfig(next);
    if (result === 'stale') {
      return fail(
        'Someone changed these values after you opened this page. Reload to see the latest, then try again.',
      );
    }
  } catch (error) {
    console.error('[admin/app-config] write failed:', (error as Error).message);
    return fail(describeDbError(error));
  }

  // A trail in the server log: the shared admin password has no per-person
  // identity. `warn` because the lint allows only warn/error, and a change that
  // can lock users out deserves to stand out in the log anyway.
  console.warn(
    `[admin/app-config] ${next.platform}: min ${saved.minVersion} → ${next.minVersion}, ` +
      `latest ${saved.latestVersion} → ${next.latestVersion} ` +
      `(by ${(await adminIdentity()) ?? 'shared password'})`,
  );
  invalidateQueryCache('app-config');
  revalidatePath('/app-config');
  return {
    status: 'saved',
    message: `Saved. ${PLATFORM_LABELS[next.platform]} apps pick this up within about a minute.`,
    errors: {},
  };
}
