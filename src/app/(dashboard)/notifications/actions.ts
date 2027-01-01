'use server';

import { AdminApiError, createMessage, messageAudience, sendNextMessages } from '@/lib/admin-api';
import { requireAdmin } from '@/lib/auth';
import { invalidateQueryCache } from '@/lib/cache';
import {
  cleanDraft,
  draftProblem,
  MAX_MESSAGE_USERS,
  type AudienceCount,
  type MessageAudience,
  type MessageDraft,
  type SendProgress,
} from '@/lib/messages';
import { isUuid, parseUserListParams, type UserListParams } from '@/lib/params';
import { getTestAccounts, listUserIds, type TestAccount } from '@/lib/queries';
import { userListUrl } from '@/queries/users';

/**
 * Server Functions for push messages. Each checks the admin session, then
 * asks the backend, which checks every rule again and does the sending.
 */

export type ActionResult<T> = { ok: true; value: T } | { ok: false; message: string };

function failure(error: unknown): { ok: false; message: string } {
  if (error instanceof AdminApiError) return { ok: false, message: error.message };
  console.error('[admin/messages] unexpected error:', (error as Error).message);
  return { ok: false, message: 'Something went wrong. Check the server log.' };
}

function validIds(ids: unknown): string[] | null {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_MESSAGE_USERS) return null;
  const unique = [...new Set(ids)];
  return unique.every((id) => typeof id === 'string' && isUuid(id)) ? (unique as string[]) : null;
}

const TOO_MANY = `Select between 1 and ${MAX_MESSAGE_USERS} people.`;

/** `null` means everyone. */
export async function audienceAction(
  userIds: string[] | null,
): Promise<ActionResult<AudienceCount>> {
  await requireAdmin();
  const ids = userIds === null ? undefined : validIds(userIds);
  if (ids === null) return { ok: false, message: TOO_MANY };
  try {
    return { ok: true, value: await messageAudience(ids) };
  } catch (error) {
    return failure(error);
  }
}

export async function testAccountsAction(): Promise<ActionResult<TestAccount[]>> {
  await requireAdmin();
  try {
    return { ok: true, value: await getTestAccounts() };
  } catch (error) {
    return failure(error);
  }
}

/** Every id the Users filters match. */
export async function matchingUserIdsAction(
  params: UserListParams,
): Promise<ActionResult<string[]>> {
  await requireAdmin();
  try {
    // Through the URL form, so the filters are validated like any request's.
    const url = Object.entries(userListUrl(params)).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)] as const],
    );
    const ids = await listUserIds(
      parseUserListParams(Object.fromEntries(url)),
      MAX_MESSAGE_USERS + 1,
    );
    if (ids.length > MAX_MESSAGE_USERS) {
      return {
        ok: false,
        message: `More than ${MAX_MESSAGE_USERS} people match. Narrow the filters, or use “Send to all users” on Notifications.`,
      };
    }
    return { ok: true, value: ids };
  } catch (error) {
    return failure(error);
  }
}

/** Saves the message. Nothing leaves until `sendNextAction`. */
export async function createMessageAction(input: {
  id: string;
  audience: MessageAudience;
  userIds: string[] | null;
  draft: MessageDraft;
  confirm: string;
}): Promise<ActionResult<string>> {
  const admin = await requireAdmin();
  if (!isUuid(String(input.id))) return { ok: false, message: 'Reload the page.' };
  const draft: MessageDraft = {
    title: String(input.draft?.title ?? '').trim(),
    body: String(input.draft?.body ?? '').trim(),
    push: input.draft?.push === true,
    popup: input.draft?.popup === true,
    popupBody: String(input.draft?.popupBody ?? ''),
    target: input.draft?.target,
    contact: input.draft?.contact === true,
  };
  const problem = draftProblem(draft);
  if (problem) return { ok: false, message: problem };

  const everyone = input.audience === 'all';
  const ids = everyone ? null : validIds(input.userIds);
  if (!everyone && !ids) return { ok: false, message: TOO_MANY };

  try {
    const { id } = await createMessage({
      ...cleanDraft(draft),
      id: input.id,
      audience: input.audience,
      actor: admin.identity.slice(0, 100),
      ...(ids ? { userIds: ids } : { confirm: String(input.confirm) }),
    });
    await invalidateQueryCache('messages');
    return { ok: true, value: id };
  } catch (error) {
    return failure(error);
  }
}

/** One step: the next 100 people. The page calls it until nobody is left. */
export async function sendNextAction(id: string): Promise<ActionResult<SendProgress>> {
  await requireAdmin();
  if (!isUuid(String(id))) return { ok: false, message: 'Reload the page.' };
  try {
    const value = await sendNextMessages(id);
    await Promise.all(
      ['messages', 'notifications', 'user'].map((group) => invalidateQueryCache(group)),
    );
    return { ok: true, value };
  } catch (error) {
    return failure(error);
  }
}
