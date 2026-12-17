/**
 * Moment feedback page (2026-12-17, S6): the notes people send from the
 * player ("Something sound off?") about one of their own AI-written moments,
 * from `public.moment_feedback`. Read by a person; nothing is automated.
 *
 * Pure helpers so they can be tested without a database.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export const FEEDBACK_RANGES = ['7d', '30d', '90d'] as const;
export type FeedbackRange = (typeof FEEDBACK_RANGES)[number];

export const FEEDBACK_RANGE_LABELS: Record<FeedbackRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

export const FEEDBACK_RANGE_DAYS: Record<FeedbackRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

/** The most notes the page lists at once, newest first. */
export const FEEDBACK_LIMIT = 200;

export function parseFeedbackParams(raw: RawParams): { range: FeedbackRange } {
  const range = first(raw.range);
  return {
    range: (FEEDBACK_RANGES as readonly string[]).includes(range ?? '')
      ? (range as FeedbackRange)
      : '30d',
  };
}

const MOMENT_TYPE_LABELS: Record<string, string> = {
  letter: 'Letter',
  daily: 'Daily',
  ondemand: 'Manifest',
  milestone: 'Milestone',
  winback: 'Win-back',
};

/** The moment's type (the `moment_type` enum) in words; unknown values pass through. */
export function momentTypeLabel(type: string | null): string {
  if (!type) return 'Unknown type';
  return MOMENT_TYPE_LABELS[type] ?? type.replaceAll('_', ' ');
}

const GOAL_LABELS: Record<string, string> = {
  confidence: 'Confidence',
  love: 'Love',
  money: 'Money',
  career: 'Career',
  calm: 'Calm',
  habits: 'Habits',
};

/** The moment's goal area in words; "No goal" when it has none. */
export function goalLabel(goal: string | null): string {
  if (!goal) return 'No goal';
  return GOAL_LABELS[goal] ?? goal;
}

/** "12 notes", "1 note", with "(showing the newest 200)" when the list is cut. */
export function countLine(total: number, shown: number): string {
  const base = `${total} ${total === 1 ? 'note' : 'notes'}`;
  return shown < total ? `${base} (showing the newest ${shown})` : base;
}
