import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  charmPrice,
  MAX_SUGGESTED_DISCOUNT,
  offerIdeas,
  PLANS,
  planForProduct,
  planPriceLabel,
  suggestForPlan,
  TARGET_MARGIN,
  trialPayback,
  whatIf,
  type UserCostStats,
} from './pricing.ts';
import { STORE_FEE } from './profit.ts';

const stats = (over: Partial<UserCostStats> = {}): UserCostStats => ({
  users: 20,
  avg: 0.12,
  p50: 0.08,
  p90: 0.4,
  max: 1.2,
  first3Avg: 0.05,
  first3P90: 0.15,
  first7Avg: 0.09,
  first7P90: 0.3,
  ...over,
});
const monthly = PLANS.find((p) => p.key === 'monthly')!;
const annual = PLANS.find((p) => p.key === 'annual')!;

test('a suggested discount covers a heavy user and keeps the target margin on a typical one', () => {
  for (const plan of PLANS) {
    const s = suggestForPlan(plan, stats());
    const w = whatIf(plan, s.suggestedDiscount, stats());
    assert.ok(w.profitHeavy >= 0, `${plan.key} loses money on a heavy user`);
    assert.ok(w.marginTypical! >= TARGET_MARGIN - 1e-9, `${plan.key} margin below target`);
    assert.ok(s.suggestedDiscount <= MAX_SUGGESTED_DISCOUNT);
  }
});

test('expensive users cut the suggested discount, down to none', () => {
  const cheap = suggestForPlan(monthly, stats()).suggestedDiscount;
  const costly = suggestForPlan(monthly, stats({ avg: 2, p90: 8 })).suggestedDiscount;
  assert.ok(costly < cheap);
  assert.equal(suggestForPlan(monthly, stats({ avg: 20, p90: 40 })).suggestedDiscount, 0);
});

test('break-even price covers a heavy user after store fees', () => {
  const s = suggestForPlan(annual, stats());
  assert.equal(
    Math.round(s.breakEvenPrice * 1e6),
    Math.round(((0.4 * 365) / 30 / (1 - STORE_FEE)) * 1e6),
  );
});

test('trial payback and charm prices', () => {
  const t = trialPayback(annual, 7, stats());
  assert.equal(t.cost, 0.09);
  assert.equal(Math.round(t.breakEvenConversion! * 1e6), Math.round((0.09 / (49.99 * 0.85)) * 1e6));
  assert.equal(charmPrice(12.37), 11.99);
  assert.equal(charmPrice(0.4), 0.99);
  assert.equal(charmPrice(49.99 * 0.4), 19.99);
});

test('offer ideas read the real numbers', () => {
  const ideas = offerIdeas(
    PLANS.map((p) => suggestForPlan(p, stats())),
    stats(),
  );
  assert.ok(ideas.some((i) => i.startsWith('Annual intro offer')));
  assert.ok(ideas.some((i) => i.includes('saves 72%')));
});

test('planForProduct places store product ids on a plan', () => {
  assert.equal(planForProduct('aura_premium_weekly')?.key, 'weekly');
  assert.equal(planForProduct('aura_premium_monthly')?.key, 'monthly');
  assert.equal(planForProduct('aura_premium_annual')?.key, 'annual');
  assert.equal(planForProduct('aura_premium_annual:yearly-base')?.key, 'annual');
  assert.equal(planForProduct('aura_lifetime'), null);
  assert.equal(planForProduct(null), null);
});

test('planPriceLabel shows the list price per period', () => {
  const monthly = planForProduct('aura_premium_monthly');
  assert.ok(monthly);
  assert.equal(planPriceLabel(monthly), `$${monthly.price.toFixed(2)} / month`);
});
