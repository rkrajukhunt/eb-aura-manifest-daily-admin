/**
 * Where a reply to a Support & Connect message goes.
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
