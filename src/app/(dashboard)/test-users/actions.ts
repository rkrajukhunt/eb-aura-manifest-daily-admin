'use server';

import { revalidatePath } from 'next/cache';

import { AdminApiError, executeTestUsers, markInternal, previewTestUsers } from '@/lib/admin-api';
import { adminIdentity, requireAdmin } from '@/lib/auth';
import { invalidateQueryCache } from '@/lib/cache';
import {
  isUuid,
  MAX_USERS_PER_CHUNK,
  MAX_USERS_PER_RUN,
  optionsFor,
  type ExecuteResult,
  type Preview,
  type PurgeMode,
  type PurgeOptions,
} from '@/lib/test-users';

/**
 * Server Functions for the Test users page (#62). Each one checks the admin
 * session itself, then calls the backend — which checks every safety rule
 * again. Nothing here writes to the database.
 */

export type ActionResult<T> = { ok: true; value: T } | { ok: false; message: string };

function failure(error: unknown): { ok: false; message: string } {
  if (error instanceof AdminApiError) return { ok: false, message: error.message };
  console.error('[admin/test-users] unexpected error:', (error as Error).message);
  return { ok: false, message: 'Something went wrong. Check the server log.' };
}

function validIds(ids: unknown, max: number): string[] | null {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > max) return null;
  const unique = [...new Set(ids)];
  return unique.every((id) => typeof id === 'string' && isUuid(id)) ? (unique as string[]) : null;
}

/** Dry run. Deletes nothing. */
export async function previewAction(
  mode: PurgeMode,
  userIds: string[],
  options: PurgeOptions,
): Promise<ActionResult<Preview>> {
  await requireAdmin();
  if (mode !== 'delete' && mode !== 'reset') return { ok: false, message: 'Unknown action.' };
  const ids = validIds(userIds, MAX_USERS_PER_RUN);
  if (!ids) {
    return { ok: false, message: `Select between 1 and ${MAX_USERS_PER_RUN} users.` };
  }
  try {
    return { ok: true, value: await previewTestUsers(mode, ids, optionsFor(mode, options)) };
  } catch (error) {
    return failure(error);
  }
}

/** One chunk of a confirmed preview; the page calls this until every user has a result. */
export async function executeChunkAction(input: {
  token: string;
  confirm: string;
  actor: string;
  userIds: string[];
  actionId?: string;
}): Promise<ActionResult<ExecuteResult>> {
  await requireAdmin();
  const ids = validIds(input.userIds, MAX_USERS_PER_CHUNK);
  if (!ids || typeof input.token !== 'string' || typeof input.confirm !== 'string') {
    return { ok: false, message: 'Preview again and retry.' };
  }
  // Signed in with Google: the audit names the account, not what was typed (#28 item 10).
  const actor =
    (await adminIdentity()) ?? (typeof input.actor === 'string' ? input.actor.trim() : '');
  if (!actor || actor.length > 100)
    return { ok: false, message: 'Enter your name (who is running this).' };
  if (input.actionId !== undefined && !isUuid(input.actionId)) {
    return { ok: false, message: 'Preview again and retry.' };
  }

  try {
    const value = await executeTestUsers({
      token: input.token,
      confirm: input.confirm,
      actor,
      userIds: ids,
      ...(input.actionId ? { actionId: input.actionId } : {}),
    });
    invalidateQueryCache();
    if (value.status !== 'running') revalidatePath('/test-users');
    return { ok: true, value };
  } catch (error) {
    return failure(error);
  }
}

export interface MarkInternalState {
  status: 'idle' | 'saved' | 'error';
  message: string | null;
}

export async function markInternalAction(
  _previous: MarkInternalState,
  formData: FormData,
): Promise<MarkInternalState> {
  await requireAdmin();
  const userId = String(formData.get('userId') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();
  const actor = (await adminIdentity()) ?? String(formData.get('actor') ?? '').trim();

  if (!isUuid(userId))
    return { status: 'error', message: 'Paste the user id (a UUID) from the user’s page.' };
  if (!actor || actor.length > 100) return { status: 'error', message: 'Enter your name.' };
  if (note.length > 200) return { status: 'error', message: 'Keep the note to 200 characters.' };

  try {
    const result = await markInternal({ userId, actor, ...(note ? { note } : {}) });
    invalidateQueryCache();
    revalidatePath('/test-users');
    return {
      status: 'saved',
      message:
        result.outcome === 'marked'
          ? 'Marked as internal. The account now counts as Test and appears in this list.'
          : 'This account was already internal.',
    };
  } catch (error) {
    return { status: 'error', message: failure(error).message };
  }
}
