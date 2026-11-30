/**
 * Quality and safety page (#28, item 7): counts only, never content.
 *
 * - QA rejections: jobs finished `qa_failed`, error `qa:<rule>,<rule>`
 *   (jobs.service.ts), counted per rule.
 * - Refines: jobs of kind `refine`, and ready moments that replace another
 *   (`moments.refine_of`).
 * - Crisis path: the backend doesn't store crisis results. Its classifier only
 *   runs after a keyword pre-check flags the text, and each run is one
 *   `llm_usage` row with artifact `crisis_check` (#32). So the page counts how
 *   often the check ran, not how many were confirmed.
 *
 * Pure helpers so they can be tested without a database.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export const QUALITY_RANGES = ['7d', '30d', '90d'] as const;
export type QualityRange = (typeof QUALITY_RANGES)[number];

export const QUALITY_RANGE_LABELS: Record<QualityRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

export const QUALITY_RANGE_DAYS: Record<QualityRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

export function parseQualityParams(raw: RawParams): { range: QualityRange } {
  const range = first(raw.range);
  return {
    range: (QUALITY_RANGES as readonly string[]).includes(range ?? '')
      ? (range as QualityRange)
      : '30d',
  };
}

/** A QA rule id as a heading: `banned_phrase` → "Banned phrase". */
export function qaRuleLabel(rule: string): string {
  const words = rule.replaceAll(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : rule;
}
