import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  blendedRoas,
  costPer,
  formatMoney,
  formatRatio,
  inrPerUsd,
  parseAdsRange,
  rate,
  roas,
} from './ads.ts';

const NOW = new Date('2026-11-27T10:00:00Z');

describe('parseAdsRange', () => {
  it('defaults to the last 7 days, inclusive', () => {
    assert.deepEqual(parseAdsRange({}, NOW), { key: '7d', from: '2026-11-21', to: '2026-11-27' });
    assert.deepEqual(parseAdsRange({ range: 'junk' }, NOW).key, '7d');
  });

  it('28 days', () => {
    assert.deepEqual(parseAdsRange({ range: '28d' }, NOW), {
      key: '28d',
      from: '2026-10-31',
      to: '2026-11-27',
    });
  });

  it('custom: swapped ends, future clamp, 366-day cap, bad input falls back', () => {
    assert.deepEqual(
      parseAdsRange({ range: 'custom', from: '2026-11-20', to: '2026-11-01' }, NOW),
      {
        key: 'custom',
        from: '2026-11-01',
        to: '2026-11-20',
      },
    );
    assert.equal(
      parseAdsRange({ range: 'custom', from: '2026-11-01', to: '2027-01-01' }, NOW).to,
      '2026-11-27',
    );
    assert.equal(
      parseAdsRange({ range: 'custom', from: '2020-01-01', to: '2026-11-27' }, NOW).from,
      '2025-11-27',
    );
    assert.equal(parseAdsRange({ range: 'custom', from: 'x', to: '2026-11-01' }, NOW).key, '7d');
  });
});

describe('cost and ROAS arithmetic', () => {
  it('cost per result, and null for zero results (never Infinity)', () => {
    assert.equal(costPer(3000, 10), 300);
    assert.equal(costPer(3000, 0), null);
    assert.equal(costPer(0, 0), null);
    assert.equal(costPer(0, 5), 0);
  });

  it('ROAS is null with zero spend', () => {
    assert.equal(roas(500, 1000), 0.5);
    assert.equal(roas(500, 0), null);
    assert.equal(roas(0, 1000), 0);
  });

  it('blended ROAS converts USD revenue at the stated rate', () => {
    assert.equal(blendedRoas(100, 8800, 88), 1);
    assert.equal(blendedRoas(100, 0, 88), null);
    assert.equal(blendedRoas(100, 8800, 0), null);
  });

  it('rates', () => {
    assert.equal(rate(1, 4), 0.25);
    assert.equal(rate(1, 0), null);
  });

  it('formats a missing value as a dash', () => {
    assert.equal(formatMoney(null, 'INR'), '—');
    assert.equal(formatRatio(null), '—');
    assert.equal(formatRatio(1.234), '1.23×');
    assert.match(formatMoney(2150, 'INR'), /2,150/);
  });

  it('the INR/USD rate falls back to a stated default', () => {
    assert.equal(inrPerUsd('83.5'), 83.5);
    assert.equal(inrPerUsd(undefined), 88);
    assert.equal(inrPerUsd('-1'), 88);
  });
});
