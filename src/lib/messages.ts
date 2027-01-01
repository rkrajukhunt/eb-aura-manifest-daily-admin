/**
 * Messages written in the admin panel (a push, a popup in the app, or both): limits, ready texts and shapes.
 * The backend (`/v1/admin/messages`) checks every limit again.
 */

export const TITLE_MAX = 65;
/** A push is cut off on the lock screen; a popup scrolls. */
export const PUSH_MAX = 240;
export const POPUP_MAX = 1_000;
/** People in one message, unless it goes to everyone. */
export const MAX_MESSAGE_USERS = 2_000;
export const CONFIRM_WORD = 'SEND';

export const MESSAGE_TARGETS = ['home', 'subscription', 'store'] as const;
export type MessageTarget = (typeof MESSAGE_TARGETS)[number];
export const TARGET_LABELS: Record<MessageTarget, string> = {
  home: 'Home',
  subscription: 'Subscription settings',
  store: 'App store page',
};

export type MessageAudience = 'users' | 'all' | 'test';

export interface MessageDraft {
  title: string;
  body: string;
  /** Sent to the phone's notifications. */
  push: boolean;
  /** Shown inside the app: on a tap of the push, or the next time it opens. */
  popup: boolean;
  /** A longer text for the popup when both are on. Empty: the popup repeats `body`. */
  popupBody: string;
  target: MessageTarget;
  /** A “Direct contact” link in the popup, which opens Support in the app. */
  contact: boolean;
}

/** What one send goes out as. */
type Channels = Pick<MessageDraft, 'push' | 'popup'>;

export function channelLabel({ push, popup }: Channels): string {
  return push && popup ? 'Push and popup' : push ? 'Push' : 'Popup';
}

export function bodyMax({ push }: Pick<MessageDraft, 'push'>): number {
  return push ? PUSH_MAX : POPUP_MAX;
}

/** Trimmed, with the longer text only where it is used. */
export function cleanDraft(
  draft: MessageDraft,
): Omit<MessageDraft, 'popupBody' | 'contact'> & { popupBody?: string; contact?: true } {
  const { popupBody, contact, ...rest } = draft;
  const longer = draft.push && draft.popup ? popupBody.trim() : '';
  return {
    ...rest,
    title: draft.title.trim(),
    body: draft.body.trim(),
    // Left out when off, so a backend without this option still accepts the message.
    ...(draft.popup && contact ? { contact: true as const } : {}),
    ...(longer ? { popupBody: longer } : {}),
  };
}

export const MESSAGE_TEMPLATES: {
  key: string;
  label: string;
  draft: Pick<MessageDraft, 'title' | 'body' | 'target'>;
}[] = [
  {
    key: 'update',
    label: 'Update available',
    draft: {
      title: 'A new version of Aura is ready',
      body: 'Update Aura from your app store to get the latest fixes and improvements.',
      target: 'store',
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

const NEEDS_VERSION = 'This needs an app version with popups.';

/** Who gets the message and how, for the message window. */
export function audienceSentence(
  { selected, reachable }: AudienceCount,
  { push, popup }: Channels,
): string {
  if (selected === 0) return 'These accounts no longer exist.';
  if (!push && !popup) return 'Choose how to send it.';
  const people = `${selected} ${selected === 1 ? 'person' : 'people'}`;
  const sees = selected === 1 ? 'sees' : 'see';
  if (!push)
    return `${people} ${sees} the popup the next time they open the app, within 14 days. No push goes out. ${NEEDS_VERSION}`;
  const reach =
    reachable === 0
      ? 'Nobody here can get a push: notifications are off or the app was removed.'
      : `${reachable} of ${selected} can get the push.`;
  if (!popup)
    return reachable > 0 && reachable < selected
      ? `${reach} The others get nothing, unless you add the popup.`
      : reach;
  return `${reach} A tap opens the popup. Anyone who doesn’t tap sees it the next time they open the app, within 14 days. ${NEEDS_VERSION}`;
}

/** The problem with a draft, or null when it can be sent. */
export function draftProblem(draft: MessageDraft): string | null {
  const title = draft.title.trim();
  const body = draft.body.trim();
  if (!draft.push && !draft.popup) return 'Choose a push notification, a popup, or both.';
  if (!title) return 'Write a title.';
  if (!body) return 'Write a message.';
  if (title.length > TITLE_MAX) return `Keep the title to ${TITLE_MAX} characters.`;
  if (body.length > bodyMax(draft))
    return `Keep the ${draft.push ? 'push message' : 'popup'} to ${bodyMax(draft)} characters.`;
  if (draft.push && draft.popup && draft.popupBody.trim().length > POPUP_MAX)
    return `Keep the popup to ${POPUP_MAX} characters.`;
  if (!(MESSAGE_TARGETS as readonly string[]).includes(draft.target)) return 'Pick where it opens.';
  return null;
}

export function resultSentence(totals: SendTotals): string {
  return [
    `Sent to ${totals.sent}`,
    ...(totals.unreachable > 0 ? [`${totals.unreachable} without a push`] : []),
    ...(totals.failed > 0 ? [`${totals.failed} failed`] : []),
    ...(totals.remaining > 0 ? [`${totals.remaining} still waiting`] : []),
  ].join(' · ');
}
