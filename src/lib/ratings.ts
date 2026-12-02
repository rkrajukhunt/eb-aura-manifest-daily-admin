/**
 * Store rating page (2026-12-02): the app's store-rating ask, per arm of the
 * `review-prompt-timing` A/B test, from `public.review_prompt_events`.
 *
 * - `control` asks after her 2nd counted moment (shipped), `first` after her 1st.
 * - A moment counts when she finishes it, or leaves it after 15+ seconds.
 * - Neither store reports whether she rated, or even whether the sheet showed:
 *   these rows say Aura ASKED. Read the star ratings in App Store Connect and
 *   Play Console over the same dates to judge the arms.
 *
 * Pure helpers so they can be tested without a database.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export const RATING_RANGES = ['7d', '30d', '90d'] as const;
export type RatingRange = (typeof RATING_RANGES)[number];

export const RATING_RANGE_LABELS: Record<RatingRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

export const RATING_RANGE_DAYS: Record<RatingRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

export function parseRatingParams(raw: RawParams): { range: RatingRange } {
  const range = first(raw.range);
  return {
    range: (RATING_RANGES as readonly string[]).includes(range ?? '')
      ? (range as RatingRange)
      : '30d',
  };
}

/** The experiment arms, in display order. */
export const RATING_ARMS = ['control', 'first'] as const;
export type RatingArm = (typeof RATING_ARMS)[number];

/** A human name for an arm; unknown values are shown as they are. */
export function armLabel(arm: string): string {
  if (arm === 'control') return 'Control: after the 2nd moment';
  if (arm === 'first') return 'Test: after the 1st moment';
  return arm;
}

/** `ios` / `android` → a label. */
export function platformLabel(platform: string): string {
  if (platform === 'ios') return 'iPhone / iPad';
  if (platform === 'android') return 'Android';
  return platform;
}

/** People asked, as a share of people with at least one counted moment; null when none. */
export function promptRate(prompted: number, counted: number): number | null {
  return counted > 0 ? prompted / counted : null;
}
