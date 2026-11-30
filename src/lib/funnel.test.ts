import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cohortReady, funnelRows, parseFunnelParams } from './funnel.ts';

describe('parseFunnelParams (#28)', () => {
  it('defaults to the last 90 days of sign-ups', () => {
    assert.deepEqual(parseFunnelParams({}), { range: '90d' });
  });

  it('accepts the known ranges and nothing else', () => {
    assert.deepEqual(parseFunnelParams({ range: 'all' }), { range: 'all' });
    assert.deepEqual(parseFunnelParams({ range: '30d' }), { range: '30d' });
    assert.deepEqual(parseFunnelParams({ range: '7y' }), { range: '90d' });
  });
});

describe('funnelRows', () => {
  it('works out share of start, share of previous and drop-off', () => {
    const rows = funnelRows([
      { key: 'signed_up', label: 'Signed up', users: 200 },
      { key: 'started', label: 'Started onboarding', users: 150 },
      { key: 'finished', label: 'Finished onboarding', users: 90 },
    ]);
    assert.deepEqual(
      rows.map((r) => [r.ofStart, r.ofPrevious, r.dropped]),
      [
        [1, null, 0],
        [0.75, 0.75, 50],
        [0.45, 0.6, 60],
      ],
    );
  });

  it('never reports a negative drop when a later step is larger', () => {
    const rows = funnelRows([
      { key: 'a', label: 'A', users: 10 },
      { key: 'b', label: 'B', users: 12 },
    ]);
    assert.equal(rows[1]?.dropped, 0);
    assert.equal(rows[1]?.ofPrevious, 1.2);
  });

  it('has no rates for an empty cohort', () => {
    const rows = funnelRows([
      { key: 'a', label: 'A', users: 0 },
      { key: 'b', label: 'B', users: 0 },
    ]);
    assert.equal(rows[0]?.ofStart, null);
    assert.equal(rows[1]?.ofPrevious, null);
  });
});

describe('cohortReady', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');

  it('waits until every member of the cohort has reached the day', () => {
    // Someone who signed up at 23:59 on 21 Nov is in "day 7" until 23:59 on
    // 29 Nov, so that week's day-7 number is complete by now; 22 Nov's isn't.
    assert.equal(cohortReady('2026-11-21', 7, now), true);
    assert.equal(cohortReady('2026-11-22', 7, now), false);
    assert.equal(cohortReady('2026-11-27', 1, now), true);
    assert.equal(cohortReady('2026-11-28', 1, now), false);
  });

  it('is never ready for a bad date', () => {
    assert.equal(cohortReady('not-a-date', 1, now), false);
  });
});
