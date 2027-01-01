'use server';

import { AdminApiError, replyToTicket, setTicketStatus } from '@/lib/admin-api';
import { requireAdmin } from '@/lib/auth';
import { invalidateQueryCache } from '@/lib/cache';
import { isUuid } from '@/lib/params';
import { isTicketStatus, REPLY_MAX, type ReplyResult, type TicketStatus } from '@/lib/support';

/**
 * Server Functions for support tickets. Each checks the admin session, then
 * asks the backend, which checks every rule again and does the writing.
 */

type ActionResult<T> = { ok: true; value: T } | { ok: false; message: string };

const RELOAD = { ok: false, message: 'Reload the page.' } as const;

function failure(error: unknown): { ok: false; message: string } {
  if (error instanceof AdminApiError) return { ok: false, message: error.message };
  console.error('[admin/support] unexpected error:', (error as Error).message);
  return { ok: false, message: 'Something went wrong. Check the server log.' };
}

export async function replyAction(input: {
  ticketId: string;
  id: string;
  message: string;
  seenMessageId: string;
}): Promise<ActionResult<ReplyResult>> {
  const admin = await requireAdmin();
  const { ticketId, id, seenMessageId } = input;
  if (![ticketId, id, seenMessageId].every((value) => isUuid(String(value)))) return RELOAD;
  const message = String(input.message ?? '').trim();
  if (!message) return { ok: false, message: 'Write a reply.' };
  if (message.length > REPLY_MAX) {
    return { ok: false, message: `Keep the reply to ${REPLY_MAX} characters.` };
  }
  try {
    const value = await replyToTicket(ticketId, {
      id,
      message,
      seenMessageId,
      actor: admin.identity.slice(0, 100),
    });
    await invalidateQueryCache('support');
    return { ok: true, value };
  } catch (error) {
    return failure(error);
  }
}

export async function setStatusAction(input: {
  ticketId: string;
  status: TicketStatus;
  seenMessageId: string;
}): Promise<ActionResult<true>> {
  await requireAdmin();
  const { ticketId, status, seenMessageId } = input;
  if (![ticketId, seenMessageId].every((value) => isUuid(String(value)))) return RELOAD;
  if (!isTicketStatus(status)) return RELOAD;
  try {
    await setTicketStatus(ticketId, { status, seenMessageId });
    await invalidateQueryCache('support');
    return { ok: true, value: true };
  } catch (error) {
    return failure(error);
  }
}
