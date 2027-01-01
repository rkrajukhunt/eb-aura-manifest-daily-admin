/**
 * Notifications page (#28, item 5): what we sent, what was opened, and who
 * can't be reached. Pure helpers (params, labels, rates) so they can be tested
 * without a database; the SQL lives in queries.ts.
 *
 * What the database records: one `notification_sends` row per push we sent
 * (kind, sent_at, opened_at), and `notification_tokens.active`, set false when
 * Expo reports `DeviceNotRegistered` (the app is gone from that device).
 * Delivery receipts are not stored, so "delivered" can't be shown.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export const NOTIF_RANGES = ['24h', '7d', '30d'] as const;
export type NotifRange = (typeof NOTIF_RANGES)[number];

export const NOTIF_RANGE_LABELS: Record<NotifRange, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};

export const NOTIF_RANGE_DAYS: Record<NotifRange, number> = { '24h': 1, '7d': 7, '30d': 30 };

/** The kinds the backend sends (`kind` in notification_sends). */
export const NOTIF_KIND_LABELS: Record<string, string> = {
  moment_arrival: 'Moment arrived',
  manifest_ready: 'Manifest ready',
  milestone: 'Milestone letter',
  affirmation_nudge: 'Affirmation nudge',
  gratitude_evening: 'Evening gratitude',
  week_preview: 'Week preview',
  trial_reminder: 'Trial ending reminder',
  renewal_reminder: 'Renewal reminder',
  winback: 'Win-back',
  admin_message: 'Message from the admin panel',
};

export function notifKindLabel(kind: string): string {
  return NOTIF_KIND_LABELS[kind] ?? kind.replaceAll('_', ' ');
}

export interface NotificationParams {
  range: NotifRange;
  /** A kind to list, or `all`. Any string is accepted but only bound as a value. */
  kind: string;
  page: number;
}

function pageNumber(value: string | undefined): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
}

const KIND_SHAPE = /^[a-z][a-z0-9_]{0,39}$/;

export function parseNotificationParams(raw: RawParams): NotificationParams {
  const range = first(raw.range);
  const kind = first(raw.kind);
  return {
    range: (NOTIF_RANGES as readonly string[]).includes(range ?? '') ? (range as NotifRange) : '7d',
    kind: kind !== undefined && KIND_SHAPE.test(kind) ? kind : 'all',
    page: pageNumber(first(raw.page)),
  };
}

export function notificationUrlParams(p: NotificationParams): Record<string, string | undefined> {
  return {
    range: p.range === '7d' ? undefined : p.range,
    kind: p.kind === 'all' ? undefined : p.kind,
  };
}

/**
 * Opens as a share of sends. Recent sends haven't had time to be opened, so a
 * rate from the last hour reads low; the page says so.
 */
export function openRate(opened: number, sent: number): number | null {
  return sent > 0 ? opened / sent : null;
}

/** The last `count` UTC days, ending today, oldest first, as YYYY-MM-DD. */
export function lastDays(count: number, today: Date = new Date()): string[] {
  const days: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i),
    );
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}
