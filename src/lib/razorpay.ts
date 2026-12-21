/**
 * Razorpay under Google Play India User Choice Billing: the pure helpers the
 * admin uses to show it. Rows come from `razorpay_subscriptions` and
 * `google_external_transactions` (written by the backend only). No database
 * and no Next in here, so it is unit tested directly (razorpay.test.ts).
 */

/** `subscription_state.store`: null = the stores through RevenueCat. */
export type SubscriptionStore = 'razorpay' | null;

/** Google wants every external transaction reported within 24 h; past half of that we flag it. */
export const PENDING_REPORT_WARN_HOURS = 12;

/** Razorpay's dashboard page for one subscription. The id is `sub_…`. */
export function razorpaySubscriptionUrl(id: string): string {
  return `https://dashboard.razorpay.com/app/subscriptions/${encodeURIComponent(id)}`;
}

/**
 * A report still `pending` within 12 h of its deadline (`due_at`, created + 24 h),
 * or past it, is at risk of missing Google's deadline.
 */
export function isOverdueReport(
  row: { status: string; due_at: string },
  now: number = Date.now(),
): boolean {
  if (row.status !== 'pending') return false;
  const due = Date.parse(row.due_at);
  if (Number.isNaN(due)) return false;
  return now > due - PENDING_REPORT_WARN_HOURS * 3_600_000;
}

export const EXTERNAL_TRANSACTION_KIND_LABELS: Record<string, string> = {
  initial: 'First payment',
  renewal: 'Renewal',
  refund: 'Refund',
};

export function externalTransactionKindLabel(kind: string): string {
  return EXTERNAL_TRANSACTION_KIND_LABELS[kind] ?? kind;
}
