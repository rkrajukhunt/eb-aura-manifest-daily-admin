/**
 * The Ads page's arithmetic and range parsing (#46). Pure, so the numbers an
 * admin makes spend decisions on are pinned by tests.
 *
 * Two rules every number obeys:
 *   - **No division by zero turns into a number.** Cost per X with zero X, or
 *     ROAS with zero spend, is `null` and renders as "—", never 0 or Infinity.
 *   - **Currencies are never mixed silently.** Meta spend is in the ad
 *     account's currency (INR); RevenueCat revenue is USD. Blended ROAS
 *     converts revenue at a STATED rate shown on the page.
 */

export type AdsRangeKey = '7d' | '28d' | 'custom';

export interface AdsRange {
  key: AdsRangeKey;
  /** Inclusive, `YYYY-MM-DD`, UTC. */
  from: string;
  to: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysBefore(now: Date, days: number): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - days);
  return isoDay(d);
}

/**
 * `?range=7d|28d|custom&from=&to=` → an inclusive UTC day range. Anything
 * invalid falls back to the last 7 days; a custom range is capped at 366 days
 * and its ends are swapped if given backwards.
 */
export function parseAdsRange(
  params: Record<string, string | string[] | undefined>,
  now: Date = new Date(),
): AdsRange {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const key = first(params.range);
  const today = daysBefore(now, 0);

  if (key === 'custom') {
    let from = first(params.from) ?? '';
    let to = first(params.to) ?? '';
    if (
      DAY.test(from) &&
      DAY.test(to) &&
      !Number.isNaN(Date.parse(from)) &&
      !Number.isNaN(Date.parse(to))
    ) {
      if (from > to) [from, to] = [to, from];
      if (to > today) to = today;
      const span = (Date.parse(to) - Date.parse(from)) / 86_400_000;
      if (span > 365) from = isoDay(new Date(Date.parse(to) - 365 * 86_400_000));
      return { key: 'custom', from, to };
    }
  }
  if (key === '28d') return { key: '28d', from: daysBefore(now, 27), to: today };
  return { key: '7d', from: daysBefore(now, 6), to: today };
}

/** Spend per result, or null when there were no results. */
export function costPer(spend: number, count: number): number | null {
  if (!Number.isFinite(spend) || !Number.isFinite(count) || count <= 0) return null;
  return spend / count;
}

/** Return on ad spend: revenue ÷ spend, same currency. Null with no spend. */
export function roas(revenue: number, spend: number): number | null {
  if (!Number.isFinite(revenue) || !Number.isFinite(spend) || spend <= 0) return null;
  return revenue / spend;
}

/** Blended ROAS: RevenueCat USD revenue at a stated INR/USD rate over INR spend. */
export function blendedRoas(
  revenueUsd: number,
  spendInr: number,
  inrPerUsd: number,
): number | null {
  if (!Number.isFinite(inrPerUsd) || inrPerUsd <= 0) return null;
  return roas(revenueUsd * inrPerUsd, spendInr);
}

/** Share as a 0–1 fraction, or null when the base is empty. */
export function rate(part: number, whole: number): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return null;
  return part / whole;
}

export function formatMoney(value: number | null, currency: string): string {
  if (value === null) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: value >= 100 ? 0 : 2,
  }).format(value);
}

export function formatRatio(value: number | null): string {
  if (value === null) return '—';
  return `${value.toFixed(2)}×`;
}

export function formatRate(value: number | null): string {
  if (value === null) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

/** The stated INR per USD used for blended ROAS. Configurable, never guessed silently. */
export function inrPerUsd(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 88;
}
