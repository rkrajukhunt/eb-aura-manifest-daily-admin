/**
 * Funnel and retention page (#28, item 6): where new people drop off in
 * onboarding, and how many come back on day 1, 7 and 30.
 *
 * Pure helpers so they can be tested without a database; the SQL lives in
 * queries.ts. Test accounts (sandbox / internal, #14) are excluded, like the
 * other customer numbers. Ritual completion and streaks live only on the
 * phone (MMKV), so they can't be shown here.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export const FUNNEL_RANGES = ['30d', '90d', 'all'] as const;
export type FunnelRange = (typeof FUNNEL_RANGES)[number];

export const FUNNEL_RANGE_LABELS: Record<FunnelRange, string> = {
  '30d': 'Signed up in the last 30 days',
  '90d': 'Signed up in the last 90 days',
  all: 'Everyone',
};

/** Days of sign-ups to include; null = no lower bound. */
export const FUNNEL_RANGE_DAYS: Record<FunnelRange, number | null> = {
  '30d': 30,
  '90d': 90,
  all: null,
};

export function parseFunnelParams(raw: RawParams): { range: FunnelRange } {
  const range = first(raw.range);
  return {
    range: (FUNNEL_RANGES as readonly string[]).includes(range ?? '')
      ? (range as FunnelRange)
      : '90d',
  };
}

/** The retention checkpoints: active on this day after sign-up (day 0 = sign-up day). */
export const RETENTION_DAYS = [1, 7, 30] as const;
export type RetentionDay = (typeof RETENTION_DAYS)[number];

export interface FunnelStep {
  key: string;
  label: string;
  users: number;
}

export interface FunnelRow extends FunnelStep {
  /** Share of everyone who signed up. */
  ofStart: number | null;
  /** Share of the step before. */
  ofPrevious: number | null;
  /** People lost since the step before. */
  dropped: number;
}

/**
 * Adds "% of start", "% of previous step" and "dropped" to an ordered funnel.
 * A later step can exceed an earlier one (an answer kept after a screen was
 * reordered); `dropped` never goes below zero.
 */
export function funnelRows(steps: readonly FunnelStep[]): FunnelRow[] {
  const start = steps[0]?.users ?? 0;
  return steps.map((step, i) => {
    const previous = i === 0 ? step.users : (steps[i - 1]?.users ?? 0);
    return {
      ...step,
      ofStart: start > 0 ? step.users / start : null,
      ofPrevious: i === 0 ? null : previous > 0 ? step.users / previous : null,
      dropped: i === 0 ? 0 : Math.max(0, previous - step.users),
    };
  });
}

/**
 * A cohort's day-N rate is only meaningful once every member has reached day N;
 * before that the page shows it as "not yet" instead of a low number.
 */
export function cohortReady(cohortEnd: string, day: number, now: number = Date.now()): boolean {
  const end = Date.parse(`${cohortEnd}T23:59:59Z`);
  return !Number.isNaN(end) && end + (day + 1) * 86_400_000 <= now;
}
