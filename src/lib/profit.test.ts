import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  deriveProfit,
  formatMoney,
  marginHealth,
  parseProfitParams,
  periodLabel,
  STORE_FEE,
  totalOf,
  type ProfitRow,
} from './profit.ts';

const row = (over: Partial<ProfitRow> = {}): ProfitRow => ({
  start: '2026-12-01',
  revenue: 100,
  newTrials: 4,
  newPaid: 2,
  paying: 10,
  llmCost: 5,
  voiceCost: 3,
  moments: 200,
  activeUsers: 40,
  signups: 12,
  ...over,
});

test('profit is revenue after the store cut, minus AI costs', () => {
  const m = deriveProfit(row());
  assert.equal(m.netRevenue, 100 * (1 - STORE_FEE));
  assert.equal(m.cost, 8);
  assert.equal(m.profit, 85 - 8);
  assert.equal(Math.round(m.margin! * 1000) / 1000, Math.round((77 / 85) * 1000) / 1000);
  assert.equal(m.costPerMoment, 8 / 200);
  assert.equal(m.costPerActiveUser, 8 / 40);
});

test('max discount covers what a paying user costs', () => {
  const m = deriveProfit(row());
  // Cost per paying 0.8, net revenue per paying 8.5 → 1 − 0.8/8.5.
  assert.equal(Math.round(m.maxDiscount! * 1000), Math.round((1 - 0.8 / 8.5) * 1000));
  assert.equal(deriveProfit(row({ paying: null })).maxDiscount, null);
  assert.equal(deriveProfit(row({ revenue: 0 })).maxDiscount, null);
});

test('no revenue: no margin; a loss is flagged', () => {
  assert.equal(deriveProfit(row({ revenue: 0 })).margin, null);
  assert.equal(marginHealth(null), 'none');
  assert.equal(marginHealth(-0.2), 'loss');
  assert.equal(marginHealth(0.3), 'watch');
  assert.equal(marginHealth(0.8), 'good');
});

test('totals sum money and counts, keep the latest paying count', () => {
  const t = totalOf([row({ paying: 5, activeUsers: 10 }), row({ paying: 9, activeUsers: 30 })]);
  assert.equal(t.revenue, 200);
  assert.equal(t.paying, 9);
  assert.equal(t.activeUsers, 30);
  assert.equal(t.moments, 400);
});

test('params and labels', () => {
  assert.deepEqual(parseProfitParams({ period: 'quarter' }), { period: 'quarter' });
  assert.deepEqual(parseProfitParams({ period: 'bogus' }), { period: 'month' });
  assert.equal(periodLabel('2026-10-01', 'quarter'), 'Q4 2026');
  assert.equal(periodLabel('2026-01-01', 'year'), '2026');
  assert.equal(formatMoney(0.0042), '$0.0042');
  assert.equal(formatMoney(-12.4), '−$12.40');
});
