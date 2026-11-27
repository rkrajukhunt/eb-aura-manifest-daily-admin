import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  aiUsageUrlParams,
  artifactLabel,
  artifactSeriesKey,
  daysBetween,
  formatTokens,
  formatUsd,
  MAX_RANGE_DAYS,
  OTHER_KEY,
  parseAiUsageParams,
  perUser,
  seriesSlot,
  spanDays,
  stackCostByArtifact,
  stackTokens,
} from './ai-usage.ts';

const TODAY = '2026-11-27';

describe('parseAiUsageParams', () => {
  it('defaults to the last 7 UTC days, all artifacts and models, test accounts left out', () => {
    assert.deepEqual(parseAiUsageParams({}, TODAY), {
      range: '7d',
      from: '2026-11-21',
      to: TODAY,
      artifact: 'all',
      model: 'all',
      includeInternal: false,
    });
  });

  it('maps each preset to inclusive UTC days ending today', () => {
    assert.equal(parseAiUsageParams({ range: 'today' }, TODAY).from, TODAY);
    assert.equal(parseAiUsageParams({ range: '30d' }, TODAY).from, '2026-10-29');
    assert.equal(spanDays(parseAiUsageParams({ range: '90d' }, TODAY).from, TODAY), 90);
  });

  it('accepts a custom range, swapping reversed dates and stopping at today', () => {
    const p = parseAiUsageParams({ range: 'custom', from: '2026-12-05', to: '2026-11-20' }, TODAY);
    assert.equal(p.range, 'custom');
    assert.equal(p.from, '2026-11-20');
    assert.equal(p.to, TODAY);
  });

  it('uses one valid custom date for both ends', () => {
    const p = parseAiUsageParams({ range: 'custom', from: '2026-11-03' }, TODAY);
    assert.equal(p.from, '2026-11-03');
    assert.equal(p.to, '2026-11-03');
  });

  it('caps a custom range at MAX_RANGE_DAYS, keeping the end', () => {
    const p = parseAiUsageParams({ range: 'custom', from: '2025-01-01', to: '2026-11-01' }, TODAY);
    assert.equal(p.to, '2026-11-01');
    assert.equal(spanDays(p.from, p.to), MAX_RANGE_DAYS);
  });

  it('falls back to 7 days when custom dates are missing or invalid (no rollover)', () => {
    assert.equal(parseAiUsageParams({ range: 'custom' }, TODAY).range, '7d');
    assert.equal(parseAiUsageParams({ range: 'custom', from: '2026-02-31' }, TODAY).range, '7d');
    assert.equal(parseAiUsageParams({ range: 'forever' }, TODAY).range, '7d');
  });

  it('accepts real artifact and model ids and drops anything else', () => {
    const ok = parseAiUsageParams({ artifact: 'crisis_check', model: 'gpt-6.1-terra' }, TODAY);
    assert.equal(ok.artifact, 'crisis_check');
    assert.equal(ok.model, 'gpt-6.1-terra');
    const bad = parseAiUsageParams({ artifact: "x'; drop", model: 'a b' }, TODAY);
    assert.equal(bad.artifact, 'all');
    assert.equal(bad.model, 'all');
  });

  it('reads the include-test-accounts toggle', () => {
    assert.equal(parseAiUsageParams({ internal: '1' }, TODAY).includeInternal, true);
    assert.equal(parseAiUsageParams({ internal: 'yes' }, TODAY).includeInternal, false);
  });
});

describe('aiUsageUrlParams', () => {
  it('leaves defaults out and keeps custom dates', () => {
    assert.deepEqual(aiUsageUrlParams(parseAiUsageParams({}, TODAY)), {
      range: undefined,
      from: undefined,
      to: undefined,
      artifact: undefined,
      model: undefined,
      internal: undefined,
    });
    const custom = aiUsageUrlParams(
      parseAiUsageParams(
        { range: 'custom', from: '2026-11-01', to: '2026-11-02', internal: '1' },
        TODAY,
      ),
    );
    assert.equal(custom.from, '2026-11-01');
    assert.equal(custom.to, '2026-11-02');
    assert.equal(custom.internal, '1');
  });
});

describe('formatUsd', () => {
  it('shows cents and up with two decimals', () => {
    assert.equal(formatUsd(1234.567), '$1,234.57');
    assert.equal(formatUsd(0.01), '$0.01');
    assert.equal(formatUsd(0), '$0.00');
  });

  it('shows amounts under a cent with four significant digits', () => {
    assert.equal(formatUsd(0.00007), '$0.00007');
    assert.equal(formatUsd(0.000071234), '$0.00007123');
    assert.equal(formatUsd(0.0042), '$0.0042');
    assert.equal(formatUsd(0.009999), '$0.009999');
  });

  it('shows a dash for missing values', () => {
    assert.equal(formatUsd(null), '—');
    assert.equal(formatUsd(undefined), '—');
    assert.equal(formatUsd(Number.NaN), '—');
  });
});

describe('formatTokens', () => {
  it('abbreviates thousands and millions', () => {
    assert.equal(formatTokens(950), '950');
    assert.equal(formatTokens(12_340), '12.3K');
    assert.equal(formatTokens(1_000), '1K');
    assert.equal(formatTokens(4_500_000), '4.5M');
    assert.equal(formatTokens(250_000), '250K');
  });
});

describe('perUser', () => {
  it('divides, and is null when nobody was active', () => {
    assert.equal(perUser(10, 4), 2.5);
    assert.equal(perUser(10, 0), null);
  });
});

describe('artifacts', () => {
  it('labels known artifacts and prettifies new ones', () => {
    assert.equal(artifactLabel('crisis_check'), 'Crisis check');
    assert.equal(artifactLabel('new_thing'), 'new thing');
  });

  it('gives named artifacts a fixed slot and folds the rest into Other', () => {
    assert.equal(seriesSlot(artifactSeriesKey('letter')), 1);
    assert.equal(seriesSlot(artifactSeriesKey('crisis_check')), 6);
    assert.equal(artifactSeriesKey('winback'), OTHER_KEY);
    assert.equal(seriesSlot(OTHER_KEY), 0);
  });
});

describe('daysBetween', () => {
  it('lists every day inclusive, across a month end', () => {
    assert.deepEqual(daysBetween('2026-11-29', '2026-12-02'), [
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });
});

describe('stackCostByArtifact', () => {
  it('fills empty days, merges Other, and keeps series in slot order (not by size)', () => {
    const stack = stackCostByArtifact(
      [
        { day: '2026-11-01', artifact: 'daily', cost: 0.5 },
        { day: '2026-11-01', artifact: 'letter', cost: 0.1 },
        { day: '2026-11-01', artifact: 'winback', cost: 0.2 },
        { day: '2026-11-01', artifact: 'refine', cost: 0.3 },
      ],
      ['2026-11-01', '2026-11-02'],
    );
    assert.deepEqual(stack.keys, ['letter', 'daily', OTHER_KEY]);
    assert.equal(stack.days[0]!.total.toFixed(2), '1.10');
    assert.deepEqual(
      stack.days[0]!.segments.map((s) => [s.key, Number(s.value.toFixed(2))]),
      [
        ['letter', 0.1],
        ['daily', 0.5],
        [OTHER_KEY, 0.5],
      ],
    );
    assert.deepEqual(stack.days[1], { day: '2026-11-02', total: 0, segments: [] });
  });
});

describe('stackTokens', () => {
  it('splits cached out of input and reasoning out of output, never adding them twice', () => {
    const [day] = stackTokens(
      [{ day: '2026-11-01', input: 1000, cached: 600, output: 300, reasoning: 100 }],
      ['2026-11-01'],
    );
    assert.equal(day!.total, 1300);
    assert.deepEqual(
      day!.segments.map((s) => [s.key, s.value]),
      [
        ['input_fresh', 400],
        ['input_cached', 600],
        ['output_text', 200],
        ['output_reasoning', 100],
      ],
    );
  });
});
