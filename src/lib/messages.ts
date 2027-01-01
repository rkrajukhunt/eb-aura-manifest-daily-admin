/**
 * Push messages written in the admin panel: limits, ready texts and shapes.
 * The backend (`/v1/admin/messages`) checks every limit again.
 */

export const TITLE_MAX = 65;
export const BODY_MAX = 240;
/** People in one message, unless it goes to everyone. */
export const MAX_MESSAGE_USERS = 2_000;
export const CONFIRM_WORD = 'SEND';

export const MESSAGE_TARGETS = ['home', 'subscription'] as const;
export type MessageTarget = (typeof MESSAGE_TARGETS)[number];
export const TARGET_LABELS: Record<MessageTarget, string> = {
  home: 'Home',
  subscription: 'Subscription settings',
};

export type MessageAudience = 'users' | 'all' | 'test';

export interface MessageDraft {
  title: string;
  body: string;
  target: MessageTarget;
}

export const MESSAGE_TEMPLATES: { key: string; label: string; draft: MessageDraft }[] = [
  {
    key: 'update',
    label: 'Update available',
    draft: {
      title: 'A new version of Aura is ready',
      body: 'Update Aura from your app store to get the latest fixes and improvements.',
      target: 'home',
    },
  },
  {
    key: 'fixed',
    label: 'We fixed an issue',
    draft: {
      title: 'We fixed a problem in Aura',
      body: 'Something was not working as it should. It is fixed now. Thank you for your patience.',
      target: 'home',
    },
  },
];

export interface AudienceCount {
  selected: number;
  reachable: number;
}

/** What one send step did (backend SendProgress). */
export interface SendProgress {
  claimed: number;
  sent: number;
  failed: number;
  unreachable: number;
  remaining: number;
  paused: boolean;
}

export interface SendTotals {
  sent: number;
  failed: number;
  unreachable: number;
  remaining: number;
}

export function addProgress(totals: SendTotals, step: SendProgress): SendTotals {
  return {
    sent: totals.sent + step.sent,
    failed: totals.failed + step.failed,
    unreachable: totals.unreachable + step.unreachable,
    remaining: step.remaining,
  };
}

/** The problem with a draft, or null when it can be sent. */
export function draftProblem(draft: MessageDraft): string | null {
  const title = draft.title.trim();
  const body = draft.body.trim();
  if (!title) return 'Write a title.';
  if (!body) return 'Write a message.';
  if (title.length > TITLE_MAX) return `Keep the title to ${TITLE_MAX} characters.`;
  if (body.length > BODY_MAX) return `Keep the message to ${BODY_MAX} characters.`;
  if (!(MESSAGE_TARGETS as readonly string[]).includes(draft.target)) return 'Pick where it opens.';
  return null;
}

export function resultSentence(totals: SendTotals): string {
  return [
    `Sent to ${totals.sent}`,
    ...(totals.unreachable > 0 ? [`${totals.unreachable} can't be reached`] : []),
    ...(totals.failed > 0 ? [`${totals.failed} failed`] : []),
    ...(totals.remaining > 0 ? [`${totals.remaining} still waiting`] : []),
  ].join(' · ');
}
