'use server';

import { revalidatePath } from 'next/cache';

import { requireAdmin } from '@/lib/auth';
import { invalidateQueryCache } from '@/lib/cache';
import { updateAppSwitches } from '@/lib/db';
import { parseSwitchesForm, type SwitchField } from '@/lib/switches';

export interface SwitchesFormState {
  status: 'idle' | 'saved' | 'error';
  message: string | null;
  errors: Partial<Record<SwitchField, string>>;
}

/** Postgres error → a sentence an admin can act on. The raw error stays in the server log. */
function describeDbError(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  switch (code) {
    case '23514': // check_violation
      return 'The database rejected these values. Messages must be 280 characters or fewer.';
    case '42501': // insufficient_privilege
    case '25006': // read_only_sql_transaction
      return 'This database login can’t change the switches. Give it the app_switches grants from the migration, or use the main connection string.';
    case '42P01': // undefined_table
      return 'The app_switches table doesn’t exist on this database yet. Deploy the backend so its migration runs.';
    default:
      return 'The change could not be saved. Check the server log for details.';
  }
}

/** Saves the kill switches (#28 item 9). */
export async function saveAppSwitches(
  _previous: SwitchesFormState,
  formData: FormData,
): Promise<SwitchesFormState> {
  await requireAdmin();

  const parsed = parseSwitchesForm(formData);
  if (!parsed.ok) {
    return {
      status: 'error',
      message: 'Fix the highlighted fields and save again.',
      errors: parsed.errors,
    };
  }

  try {
    const result = await updateAppSwitches(parsed.value);
    if (result === 'stale') {
      return {
        status: 'error',
        message:
          'Someone changed the switches after you opened this page. Reload to see the latest, then try again.',
        errors: {},
      };
    }
  } catch (error) {
    console.error('[admin/switches] write failed:', (error as Error).message);
    return { status: 'error', message: describeDbError(error), errors: {} };
  }

  // The table's trigger keeps the full log; this line is for the server log.
  console.warn(`[admin/switches] changed by ${parsed.value.updatedBy}`);
  invalidateQueryCache('app-switches');
  revalidatePath('/app-config');
  return {
    status: 'saved',
    message: 'Saved. The apps and the backend pick this up within about a minute.',
    errors: {},
  };
}
