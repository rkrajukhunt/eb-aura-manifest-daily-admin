/**
 * AI usage (#37): pure helpers for the LLM cost page — URL params, USD
 * formatting, artifact labels and chart series. No database access here, so
 * everything is unit-tested with `node --test`.
 *
 * Days are UTC days throughout, because `llm_usage_daily` groups by UTC day.
 * The page labels its charts "UTC" so nobody reads them as local days.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// --- Range -------------------------------------------------------------------

export const AI_RANGES = ['today', '7d', '30d', '90d', 'custom'] as const;
export type AiRange = (typeof AI_RANGES)[number];

export const AI_RANGE_LABELS: Record<AiRange, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  custom: 'Custom',
};

const RANGE_DAYS: Record<Exclude<AiRange, 'custom'>, number> = {
  today: 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

/** Longest custom range: keeps the active-user scan inside the statement timeout. */
export const MAX_RANGE_DAYS = 92;

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function utcDay(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  return utcDay(new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS));
}

function validDay(value: string | undefined): string | null {
  if (!value || !ISO_DAY.test(value)) return null;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  // Rejects 2026-02-31 and the like, which Date.parse would roll over.
  return Number.isNaN(parsed) || utcDay(new Date(parsed)) !== value ? null : value;
}

/** Inclusive number of days from `from` to `to`. */
export function spanDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

/** Every UTC day from `from` to `to`, inclusive. */
export function daysBetween(from: string, to: string): string[] {
  const n = Math.max(0, spanDays(from, to));
  return Array.from({ length: n }, (_, i) => addDays(from, i));
}

// --- Params ------------------------------------------------------------------

export interface AiUsageParams {
  range: AiRange;
  /** First UTC day, inclusive (YYYY-MM-DD). */
  from: string;
  /** Last UTC day, inclusive (YYYY-MM-DD). */
  to: string;
  artifact: string | 'all';
  model: string | 'all';
  /** Count internal / test accounts in "top users" and "cost per active user". */
  includeInternal: boolean;
}

const ARTIFACT_ID = /^[a-z_]{1,40}$/;
const MODEL_ID = /^[A-Za-z0-9._:/-]{1,100}$/;

export function parseAiUsageParams(raw: RawParams, today: string = utcDay()): AiUsageParams {
  const requested = first(raw.range);
  let range: AiRange = (AI_RANGES as readonly string[]).includes(requested ?? '')
    ? (requested as AiRange)
    : '7d';

  let from: string;
  let to: string;
  if (range === 'custom') {
    let a = validDay(first(raw.from));
    let b = validDay(first(raw.to));
    if (!a && !b) {
      range = '7d';
      a = addDays(today, -6);
      b = today;
    }
    a ??= b!;
    b ??= a;
    if (a > b) [a, b] = [b, a];
    if (b > today) b = today;
    if (a > b) a = b;
    if (spanDays(a, b) > MAX_RANGE_DAYS) a = addDays(b, -(MAX_RANGE_DAYS - 1));
    from = a;
    to = b;
  } else {
    to = today;
    from = addDays(today, -(RANGE_DAYS[range] - 1));
  }

  const artifact = first(raw.artifact);
  const model = first(raw.model);
  return {
    range,
    from,
    to,
    artifact: artifact && ARTIFACT_ID.test(artifact) ? artifact : 'all',
    model: model && MODEL_ID.test(model) ? model : 'all',
    includeInternal: first(raw.internal) === '1',
  };
}

/** The params back as URL values, defaults left out (for links and pagination). */
export function aiUsageUrlParams(p: AiUsageParams): Record<string, string | undefined> {
  return {
    range: p.range === '7d' ? undefined : p.range,
    from: p.range === 'custom' ? p.from : undefined,
    to: p.range === 'custom' ? p.to : undefined,
    artifact: p.artifact === 'all' ? undefined : p.artifact,
    model: p.model === 'all' ? undefined : p.model,
    internal: p.includeInternal ? '1' : undefined,
  };
}

// --- Formatting ----------------------------------------------------------------

const usd2 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * USD with enough precision for tiny amounts: one call can cost $0.00007.
 * At or above one cent: two decimals ("$1,234.57"). Below: four significant
 * digits, trailing zeros dropped ("$0.00007123", "$0.0042").
 */
export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value === 0) return '$0.00';
  const abs = Math.abs(value);
  if (abs >= 0.01) return usd2.format(value);
  const decimals = Math.min(12, 3 - Math.floor(Math.log10(abs)));
  const text = abs.toFixed(decimals).replace(/0+$/, '').replace(/\.$/, '');
  return `${value < 0 ? '-' : ''}$${text}`;
}

/** Compact token counts for tiles and ticks: 950, 12.3K, 4.5M. */
export function formatTokens(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs < 1_000) return String(Math.round(value));
  if (abs < 1_000_000) return `${trim1(value / 1_000)}K`;
  if (abs < 1_000_000_000) return `${trim1(value / 1_000_000)}M`;
  return `${trim1(value / 1_000_000_000)}B`;
}

function trim1(n: number): string {
  return (Math.abs(n) >= 100 ? Math.round(n).toString() : n.toFixed(1)).replace(/\.0$/, '');
}

/** cost ÷ people, or null when nobody was active (shown as "—"). */
export function perUser(cost: number, users: number): number | null {
  return users > 0 ? cost / users : null;
}

// --- Artifacts -----------------------------------------------------------------

export const ARTIFACT_LABELS: Record<string, string> = {
  letter: 'Letter',
  milestone: 'Milestone letter',
  daily: 'Daily moment',
  ondemand: 'Manifest (on demand)',
  refine: 'Refine',
  affirmation_daily: 'Daily affirmation',
  affirmation_guided: 'Guided affirmation',
  winback: 'Win-back',
  crisis_check: 'Crisis check',
};

export function artifactLabel(artifact: string): string {
  return ARTIFACT_LABELS[artifact] ?? artifact.replaceAll('_', ' ');
}

/**
 * Chart colour slots follow the artifact, never its rank, so a filter never
 * repaints the survivors. Six named slots (palette validated light and dark);
 * the rest fold into "Other".
 */
const ARTIFACT_SLOTS: Record<string, number> = {
  letter: 1,
  daily: 2,
  ondemand: 3,
  affirmation_daily: 4,
  affirmation_guided: 5,
  crisis_check: 6,
};

export const OTHER_KEY = 'other';

export function artifactSeriesKey(artifact: string): string {
  return artifact in ARTIFACT_SLOTS ? artifact : OTHER_KEY;
}

/** 1–6 for named artifacts, 0 for "Other" (a neutral colour). */
export function seriesSlot(key: string): number {
  return ARTIFACT_SLOTS[key] ?? 0;
}

export function seriesLabel(key: string): string {
  return key === OTHER_KEY ? 'Other (milestone, refine, win-back)' : artifactLabel(key);
}

// --- Chart series ---------------------------------------------------------------

export interface DailyArtifactCost {
  day: string;
  artifact: string;
  cost: number;
}

export interface StackSegment {
  key: string;
  value: number;
}

export interface StackDay {
  day: string;
  total: number;
  /** In fixed series order; zero segments left out. */
  segments: StackSegment[];
}

export interface Stack {
  /** Series present anywhere in the range, in fixed slot order ("Other" last). */
  keys: string[];
  days: StackDay[];
}

function seriesOrder(a: string, b: string): number {
  const sa = seriesSlot(a) || 99;
  const sb = seriesSlot(b) || 99;
  return sa - sb;
}

/** Cost per day stacked by artifact, with every day of the range present. */
export function stackCostByArtifact(rows: DailyArtifactCost[], days: string[]): Stack {
  const byDay = new Map<string, Map<string, number>>();
  const keys = new Set<string>();
  for (const row of rows) {
    const key = artifactSeriesKey(row.artifact);
    keys.add(key);
    const day = byDay.get(row.day) ?? new Map<string, number>();
    day.set(key, (day.get(key) ?? 0) + row.cost);
    byDay.set(row.day, day);
  }
  const ordered = [...keys].sort(seriesOrder);
  return {
    keys: ordered,
    days: days.map((day) => {
      const values = byDay.get(day);
      const segments = ordered
        .map((key) => ({ key, value: values?.get(key) ?? 0 }))
        .filter((s) => s.value > 0);
      return { day, total: segments.reduce((sum, s) => sum + s.value, 0), segments };
    }),
  };
}

export interface DailyTokens {
  day: string;
  input: number;
  cached: number;
  output: number;
  reasoning: number;
}

export const TOKEN_SERIES = [
  { key: 'input_fresh', label: 'Input (not cached)', slot: 1 },
  { key: 'input_cached', label: 'Input (cached)', slot: 3 },
  { key: 'output_text', label: 'Output (answer)', slot: 2 },
  { key: 'output_reasoning', label: 'Output (reasoning)', slot: 4 },
] as const;

/**
 * Tokens per day split into their parts: cached tokens are part of input and
 * reasoning tokens part of output (vendor accounting), so each is subtracted
 * from its whole rather than added on top.
 */
export function stackTokens(rows: DailyTokens[], days: string[]): StackDay[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  return days.map((day) => {
    const r = byDay.get(day);
    const parts: Record<string, number> = {
      input_fresh: r ? Math.max(0, r.input - r.cached) : 0,
      input_cached: r ? Math.min(r.cached, r.input) : 0,
      output_text: r ? Math.max(0, r.output - r.reasoning) : 0,
      output_reasoning: r ? Math.min(r.reasoning, r.output) : 0,
    };
    const segments = TOKEN_SERIES.map((s) => ({ key: s.key, value: parts[s.key]! })).filter(
      (s) => s.value > 0,
    );
    return { day, total: segments.reduce((sum, s) => sum + s.value, 0), segments };
  });
}
