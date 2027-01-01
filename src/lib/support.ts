/** open = waiting for us, answered = waiting for them. Same list as the backend's. */
export const TICKET_STATUSES = ['open', 'in_progress', 'answered', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  answered: 'Answered',
  closed: 'Closed',
};

export function isTicketStatus(value: unknown): value is TicketStatus {
  return (TICKET_STATUSES as readonly unknown[]).includes(value);
}

const TICKET_TOPICS: Record<string, string> = {
  problem: 'Something broke',
  idea: 'An idea',
  subscription: 'Their plan',
  kind: 'A kind word',
};

export function ticketTopicLabel(topic: string | null): string {
  return topic ? (TICKET_TOPICS[topic] ?? topic) : 'No topic';
}

export const REPLY_MAX = 4_000;

export interface ReplyResult {
  status: TicketStatus;
  push: 'sent' | 'no_device' | 'failed' | 'repeat';
}

/** What happened to the push about a reply, which is saved either way. */
export const PUSH_RESULTS: Record<ReplyResult['push'], string> = {
  sent: 'A push went out.',
  no_device: 'No push: notifications are off. They see it when they open the app.',
  failed: 'The push failed. They see it when they open the app.',
  repeat: 'It was already saved.',
};

/**
 * Where a reply by email goes.
 *
 * The app's email field is optional. When she typed one, that is the reply-to.
 * When she left it blank, the reply goes to the email she signed in with — the
 * app tells her so under the field. An anonymous account with a blank field has
 * no address at all.
 */
export interface ReplyTarget {
  email: string;
  /** `typed`: she entered it in the form. `account`: her sign-in email. */
  source: 'typed' | 'account';
}

export function replyTarget(row: {
  reply_email: string | null;
  account_email: string | null;
}): ReplyTarget | null {
  const typed = row.reply_email?.trim();
  if (typed) return { email: typed, source: 'typed' };
  const account = row.account_email?.trim();
  if (account) return { email: account, source: 'account' };
  return null;
}

/**
 * The website support form's topic ids (its `support_messages.category`
 * check constraint) as readable labels. An id the website adds later still
 * shows, just unprettified.
 */
const WEB_CATEGORY_LABELS: Record<string, string> = {
  billing: 'Billing & subscriptions',
  audio: 'Audio playback',
  notifications: 'Notifications',
  account: 'Account & data',
  feedback: 'Feedback & ideas',
};

export function webCategoryLabel(category: string): string {
  return WEB_CATEGORY_LABELS[category] ?? category;
}

/**
 * Apple's "Hide My Email" relay. Apple forwards mail sent there only from
 * senders registered in the Apple Developer account (Sign in with Apple for
 * Email Communication); from anyone else it is silently dropped.
 */
export function isAppleRelay(email: string | null | undefined): boolean {
  return Boolean(email?.trim().toLowerCase().endsWith('@privaterelay.appleid.com'));
}
