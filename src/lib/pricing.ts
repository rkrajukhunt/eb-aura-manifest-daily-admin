/**
 * Offer pricing suggestions for the Profit page (2026-12-02). Pure, so the
 * maths is unit-tested. Inputs: our plan prices and what an active user
 * really costs us in AI (OpenAI + voice), typical and heavy.
 *
 * The rule behind every suggestion: an offer must still cover a HEAVY user's
 * AI cost after the store's cut, and keep a healthy margin on a TYPICAL user.
 * Hosting and other fixed costs aren't in AI cost, so a margin target is kept
 * rather than pricing down to break-even.
 */

import { STORE_FEE } from './profit.ts';

export interface Plan {
  key: 'weekly' | 'monthly' | 'annual';
  label: string;
  /** US App Store price, USD. */
  price: number;
  /** Days one payment covers. */
  days: number;
  trialDays: number;
}

/**
 * US App Store prices, read from RevenueCat's product pricing on 2026-12-02
 * (aura_premium_weekly / _monthly / _annual). Update here when prices change.
 */
export const PLANS: readonly Plan[] = [
  { key: 'weekly', label: 'Weekly', price: 6.99, days: 7, trialDays: 3 },
  { key: 'monthly', label: 'Monthly', price: 14.99, days: 30, trialDays: 3 },
  { key: 'annual', label: 'Annual', price: 49.99, days: 365, trialDays: 3 },
];

/**
 * The plan a store product id belongs to: "aura_premium_monthly" → Monthly.
 * Matches by period word, so store-specific suffixes (":monthly-base",
 * "_v2") still resolve. Null for an id we can't place.
 */
export function planForProduct(productId: string | null | undefined): Plan | null {
  if (!productId) return null;
  const id = productId.toLowerCase();
  if (/week/.test(id)) return PLANS.find((p) => p.key === 'weekly') ?? null;
  if (/month/.test(id)) return PLANS.find((p) => p.key === 'monthly') ?? null;
  if (/annual|year/.test(id)) return PLANS.find((p) => p.key === 'annual') ?? null;
  return null;
}

/** "$14.99 / month": the plan's US list price, not what this user paid. */
export function planPriceLabel(plan: Plan): string {
  const per = { weekly: 'week', monthly: 'month', annual: 'year' }[plan.key];
  return `$${plan.price.toFixed(2)} / ${per}`;
}

/** Margin a typical paying user should keep after AI cost, under any offer. */
export const TARGET_MARGIN = 0.7;
/** Never suggest more off than this, however cheap the AI is: price anchors matter. */
export const MAX_SUGGESTED_DISCOUNT = 0.6;

/** AI cost per active user over 30 days, from real usage. */
export interface UserCostStats {
  users: number;
  avg: number;
  p50: number;
  p90: number;
  max: number;
  /** Average and heavy (p90) AI cost of a user's first 3 and 7 days. */
  first3Avg: number;
  first3P90: number;
  first7Avg: number;
  first7P90: number;
}

export interface PlanSuggestion {
  plan: Plan;
  net: number;
  /** AI cost of one billing period, typical (average) and heavy (p90) user. */
  typicalCost: number;
  heavyCost: number;
  marginTypical: number;
  marginHeavy: number;
  /** Lowest price that still covers a heavy user's AI cost after store fees. */
  breakEvenPrice: number;
  /** Largest discount that still covers a heavy user. */
  maxDiscount: number;
  /** What we suggest: keeps TARGET_MARGIN on a typical user and covers a heavy one. */
  suggestedDiscount: number;
  /** The suggested offer price, ending in .99. */
  offerPrice: number;
}

const roundDownTo5 = (x: number) => Math.floor(x * 20) / 20;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** 12.37 → 11.99; anything under 1 → 0.99. */
export function charmPrice(x: number): number {
  // + 0.01 so a float like 19.996 (40% of 49.99) lands on 19.99, not 18.99.
  return Math.max(0.99, Math.round((Math.floor(x + 0.01) - 0.01) * 100) / 100);
}

export function suggestForPlan(plan: Plan, stats: UserCostStats): PlanSuggestion {
  const net = plan.price * (1 - STORE_FEE);
  const scale = plan.days / 30;
  const typicalCost = stats.avg * scale;
  const heavyCost = stats.p90 * scale;
  const maxDiscount = clamp(1 - heavyCost / net, 0, 1);
  // Discounted net revenue d must satisfy: typicalCost ≤ (1 − TARGET) · net·(1 − d).
  const byMargin = 1 - typicalCost / ((1 - TARGET_MARGIN) * net);
  const suggestedDiscount = roundDownTo5(
    clamp(Math.min(byMargin, maxDiscount, MAX_SUGGESTED_DISCOUNT), 0, 1),
  );
  return {
    plan,
    net,
    typicalCost,
    heavyCost,
    marginTypical: net > 0 ? 1 - typicalCost / net : 0,
    marginHeavy: net > 0 ? 1 - heavyCost / net : 0,
    breakEvenPrice: heavyCost / (1 - STORE_FEE),
    maxDiscount,
    suggestedDiscount,
    offerPrice: charmPrice(plan.price * (1 - suggestedDiscount)),
  };
}

/** What one discounted price leaves, for the what-if calculator. */
export function whatIf(plan: Plan, discount: number, stats: UserCostStats) {
  const price = plan.price * (1 - clamp(discount, 0, 1));
  const net = price * (1 - STORE_FEE);
  const scale = plan.days / 30;
  return {
    price,
    net,
    profitTypical: net - stats.avg * scale,
    profitHeavy: net - stats.p90 * scale,
    marginTypical: net > 0 ? 1 - (stats.avg * scale) / net : null,
    marginHeavy: net > 0 ? 1 - (stats.p90 * scale) / net : null,
  };
}

/**
 * A free trial costs AI with no revenue. It pays back when enough trials
 * convert: the share of trial users who must buy the plan to cover what all
 * the trials cost (heavy-user cost of the trial ÷ the plan's net revenue).
 */
export function trialPayback(plan: Plan, trialDays: 3 | 7, stats: UserCostStats) {
  const cost = trialDays === 3 ? stats.first3Avg : stats.first7Avg;
  const heavy = trialDays === 3 ? stats.first3P90 : stats.first7P90;
  const net = plan.price * (1 - STORE_FEE);
  return { cost, heavy, breakEvenConversion: net > 0 ? cost / net : null };
}

/** A sentence per suggestion, for the page. */
export function offerIdeas(suggestions: readonly PlanSuggestion[], stats: UserCostStats): string[] {
  const annual = suggestions.find((s) => s.plan.key === 'annual');
  const monthly = suggestions.find((s) => s.plan.key === 'monthly');
  const weekly = suggestions.find((s) => s.plan.key === 'weekly');
  const ideas: string[] = [];
  if (annual) {
    ideas.push(
      `Annual intro offer: up to ${Math.round(annual.suggestedDiscount * 100)}% off the first year ($${annual.offerPrice.toFixed(2)}) still keeps ${Math.round(TARGET_MARGIN * 100)}%+ margin on a typical user.`,
    );
  }
  if (monthly && annual) {
    const saving = 1 - annual.plan.price / (monthly.plan.price * 12);
    ideas.push(
      `Annual already saves ${Math.round(saving * 100)}% against 12 months of Monthly; lead the paywall with it and keep Monthly as the anchor.`,
    );
  }
  if (monthly) {
    ideas.push(
      `Win-back: a returning user can get Monthly at $${monthly.offerPrice.toFixed(2)} (${Math.round(monthly.suggestedDiscount * 100)}% off) for the first month without losing money even on heavy use.`,
    );
  }
  if (weekly) {
    ideas.push(
      `Weekly could safely go to $${weekly.offerPrice.toFixed(2)}, but keep it at $${weekly.plan.price.toFixed(2)}: it is the short-commitment option the paywall's "save" badge is measured against, and cheap weeks pull buyers off Annual.`,
    );
  }
  if (stats.users > 0) {
    ideas.push(
      `A 7-day free trial costs about $${stats.first7Avg.toFixed(3)} in AI per trial user (heavy users $${stats.first7P90.toFixed(3)}), versus $${stats.first3Avg.toFixed(3)} for 3 days.`,
    );
  }
  return ideas;
}
