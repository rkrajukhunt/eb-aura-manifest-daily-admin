/**
 * Profit page (2026-12-02): revenue against what the AI costs us, by week,
 * month, quarter or year, so pricing and offers never make a loss. Pure
 * helpers here (params, the maths, labels); the reads are getProfit in
 * queries.ts.
 *
 * Revenue is RevenueCat's (revenuecat_metrics_daily, gross, before the
 * store's cut). Costs are what we record per call: OpenAI (llm_usage) and
 * voice (voice_usage: Inworld, ElevenLabs credits at the plan price, or OpenAI TTS).
 * Hosting, storage and other fixed costs are not in here.
 */

export type RawParams = Record<string, string | string[] | undefined>;

export const PERIODS = ['week', 'month', 'quarter', 'year'] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<Period, string> = {
  week: 'Weekly',
  month: 'Monthly',
  quarter: 'Quarterly',
  year: 'Yearly',
};

/** How many periods each view shows, newest last. */
export const PERIOD_COUNT: Record<Period, number> = { week: 12, month: 12, quarter: 8, year: 3 };

/**
 * What Apple and Google keep: 15% in their small-business programmes (under
 * $1M a year), 30% otherwise. RevenueCat's revenue is before this.
 */
export const STORE_FEE = 0.15;

export function parseProfitParams(raw: RawParams): { period: Period } {
  const value = Array.isArray(raw.period) ? raw.period[0] : raw.period;
  return {
    period: (PERIODS as readonly string[]).includes(value ?? '') ? (value as Period) : 'month',
  };
}

/** One period as read from the database. */
export interface ProfitRow {
  /** Period start, YYYY-MM-DD (UTC). */
  start: string;
  revenue: number;
  newTrials: number;
  newPaid: number;
  /** Paying subscriptions at the end of the period (RevenueCat), or null. */
  paying: number | null;
  llmCost: number;
  voiceCost: number;
  moments: number;
  activeUsers: number;
  signups: number;
}

export interface ProfitMetrics extends ProfitRow {
  netRevenue: number;
  cost: number;
  profit: number;
  /** profit / net revenue; null with no revenue. */
  margin: number | null;
  costPerMoment: number | null;
  costPerActiveUser: number | null;
  costPerPaying: number | null;
  /** Net revenue per paying subscription. */
  revenuePerPaying: number | null;
  /**
   * The largest discount on what a paying user brings in that still covers
   * what they cost us: 1 − cost per paying user ÷ net revenue per paying user.
   * Null without paying users or revenue; can be negative (already a loss).
   */
  maxDiscount: number | null;
}

const ratio = (a: number, b: number | null): number | null => (b && b > 0 ? a / b : null);

export function deriveProfit(row: ProfitRow): ProfitMetrics {
  const netRevenue = row.revenue * (1 - STORE_FEE);
  const cost = row.llmCost + row.voiceCost;
  const profit = netRevenue - cost;
  const costPerPaying = ratio(cost, row.paying);
  const revenuePerPaying = ratio(netRevenue, row.paying);
  return {
    ...row,
    netRevenue,
    cost,
    profit,
    margin: ratio(profit, netRevenue),
    costPerMoment: ratio(cost, row.moments),
    costPerActiveUser: ratio(cost, row.activeUsers),
    costPerPaying,
    revenuePerPaying,
    maxDiscount:
      costPerPaying !== null && revenuePerPaying !== null && revenuePerPaying > 0
        ? 1 - costPerPaying / revenuePerPaying
        : null,
  };
}

/** Sums a run of periods into one (paying = the latest period's). */
export function totalOf(rows: readonly ProfitRow[]): ProfitRow {
  const last = rows.at(-1);
  const sum = (pick: (r: ProfitRow) => number) => rows.reduce((t, r) => t + pick(r), 0);
  return {
    start: rows[0]?.start ?? '',
    revenue: sum((r) => r.revenue),
    newTrials: sum((r) => r.newTrials),
    newPaid: sum((r) => r.newPaid),
    paying: last?.paying ?? null,
    llmCost: sum((r) => r.llmCost),
    voiceCost: sum((r) => r.voiceCost),
    moments: sum((r) => r.moments),
    // Distinct users don't add up across periods; the page shows the busiest.
    activeUsers: rows.reduce((m, r) => Math.max(m, r.activeUsers), 0),
    signups: sum((r) => r.signups),
  };
}

/** Margin health, for the coloured badge. */
export type Health = 'good' | 'watch' | 'loss' | 'none';

export function marginHealth(margin: number | null): Health {
  if (margin === null) return 'none';
  if (margin < 0) return 'loss';
  if (margin < 0.5) return 'watch';
  return 'good';
}

export const HEALTH_LABELS: Record<Health, string> = {
  good: 'Healthy',
  watch: 'Thin',
  loss: 'Loss',
  none: 'No revenue yet',
};

/** "Dec 2026", "Q4 2026", "2026", "w/c 30 Nov". */
export function periodLabel(start: string, period: Period): string {
  const d = new Date(`${start}T12:00:00Z`);
  const year = d.getUTCFullYear();
  if (period === 'year') return String(year);
  if (period === 'quarter') return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${year}`;
  if (period === 'month') {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      month: 'short',
      year: 'numeric',
    }).format(d);
  }
  return `w/c ${new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(d)}`;
}

/** $0.0042 for small amounts, $12.40 for larger ones. */
export function formatMoney(usd: number | null): string {
  if (usd === null || !Number.isFinite(usd)) return '—';
  const abs = Math.abs(usd);
  const digits = abs === 0 ? 2 : abs < 0.01 ? 4 : abs < 1 ? 3 : 2;
  const text = abs.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${usd < 0 ? '−' : ''}$${text}`;
}

export function formatShare(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${Math.round(value * 100)}%`;
}
