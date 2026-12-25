/**
 * Subscriptions page (#28, item 2): who is on a trial, who pays, who is about
 * to stop, read from the `subscription_state` mirror. RevenueCat keeps the
 * event history (`subscription_events` was dropped on 2026-11-24), so this page
 * links out to it rather than replaying webhooks.
 *
 * Pure helpers only (params, segment rules, labels), so they can be tested
 * without a database. The SQL lives in queries.ts and uses SEGMENT_SQL below.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The questions the page answers, each a filter over the mirror. They overlap
 * on purpose: a cancelled trial is in both "Trials" and "Cancelling".
 */
export const SUB_SEGMENTS = [
  'active',
  'trial',
  'paying',
  'cancelling',
  'billing',
  'expiring',
  'lapsed',
  'test',
] as const;
export type SubSegment = (typeof SUB_SEGMENTS)[number];

export const SUB_SEGMENT_LABELS: Record<SubSegment, string> = {
  active: 'All active',
  trial: 'Trials',
  paying: 'Paying, renewing',
  cancelling: 'Cancelled, still premium',
  billing: 'Billing issue',
  expiring: 'Ends in 7 days',
  lapsed: 'Lapsed',
  test: 'Test (sandbox / internal)',
};

export const SUB_SEGMENT_HINTS: Record<SubSegment, string> = {
  active: 'Premium or trial right now, including real payments by the team',
  trial: 'On a free trial now',
  paying: 'Paid period, auto-renew on',
  cancelling: 'Turned off auto-renew; premium until the period ends',
  billing: 'The store (or Razorpay) is retrying a failed payment; access is kept meanwhile',
  expiring: 'Premium or trial that ends within 7 days',
  lapsed: 'Was premium, period ended',
  test: 'Sandbox purchases and team accounts without a real paid plan, kept out of every number above',
};

/**
 * SQL for each segment over a row aliased `r` with a `plan` column (PLAN_SQL)
 * and the `subscription_state` columns. Fixed fragments only: nothing from the
 * request is interpolated.
 */
export const SEGMENT_SQL: Record<SubSegment, string> = {
  active: `r.plan in ('premium', 'trial')`,
  trial: `r.plan = 'trial'`,
  paying: `r.plan = 'premium' and r.will_renew`,
  cancelling: `r.plan in ('premium', 'trial') and not r.will_renew`,
  billing: `r.plan in ('premium', 'trial') and r.last_event in ('BILLING_ISSUE', 'RAZORPAY_HALTED')`,
  expiring: `r.plan in ('premium', 'trial') and r.expires_at is not null and r.expires_at <= now() + interval '7 days'`,
  lapsed: `r.plan = 'lapsed'`,
  test: `r.plan = 'test'`,
};

/**
 * Sort per segment: "ends soon" lists soonest first, everything else shows the
 * latest store event first. `r.user_id` breaks ties so pages never overlap.
 */
export const SEGMENT_ORDER_SQL: Record<SubSegment, string> = {
  active: `r.last_event_at desc nulls last, r.user_id`,
  trial: `r.expires_at asc nulls last, r.user_id`,
  paying: `r.last_event_at desc nulls last, r.user_id`,
  cancelling: `r.expires_at asc nulls last, r.user_id`,
  billing: `r.last_event_at desc nulls last, r.user_id`,
  expiring: `r.expires_at asc nulls last, r.user_id`,
  lapsed: `r.lapsed_at desc nulls last, r.user_id`,
  test: `r.updated_at desc, r.user_id`,
};

export interface SubscriptionParams {
  segment: SubSegment;
  page: number;
}

function pageNumber(value: string | undefined): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
}

export function parseSubscriptionParams(raw: RawParams): SubscriptionParams {
  const segment = first(raw.segment);
  return {
    segment: (SUB_SEGMENTS as readonly string[]).includes(segment ?? '')
      ? (segment as SubSegment)
      : 'active',
    page: pageNumber(first(raw.page)),
  };
}

/** RevenueCat event names as a support person would say them. */
export const RC_EVENT_LABELS: Record<string, string> = {
  INITIAL_PURCHASE: 'Started',
  RENEWAL: 'Renewed',
  CANCELLATION: 'Cancelled',
  UNCANCELLATION: 'Un-cancelled',
  NON_RENEWING_PURCHASE: 'One-off purchase',
  SUBSCRIPTION_PAUSED: 'Paused',
  EXPIRATION: 'Expired',
  BILLING_ISSUE: 'Billing issue',
  RAZORPAY_TRIAL: 'Started a trial (Razorpay)',
  RAZORPAY_ACTIVATED: 'Subscribed (Razorpay)',
  RAZORPAY_RENEWAL: 'Renewed (Razorpay)',
  RAZORPAY_RESUMED: 'Payments resumed (Razorpay)',
  RAZORPAY_PAYMENT_PENDING: 'Payment pending (Razorpay)',
  RAZORPAY_HALTED: 'Payments failed (Razorpay)',
  RAZORPAY_CANCELLED: 'Cancelled (Razorpay)',
  RAZORPAY_REFUND: 'Refunded (Razorpay)',
  PRODUCT_CHANGE: 'Changed plan',
  TRANSFER: 'Transferred',
  SUBSCRIPTION_EXTENDED: 'Extended',
  TEMPORARY_ENTITLEMENT_GRANT: 'Temporary access',
  REFUND_REVERSED: 'Refund reversed',
};

export function rcEventLabel(event: string | null): string | null {
  if (!event) return null;
  return RC_EVENT_LABELS[event] ?? event.replaceAll('_', ' ').toLowerCase();
}

/** Whole days from `now` until `iso` (negative once past). Null with no date. */
export function daysUntil(iso: string | null, now: number = Date.now()): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - now;
  if (Number.isNaN(ms)) return null;
  return Math.ceil(ms / 86_400_000);
}
