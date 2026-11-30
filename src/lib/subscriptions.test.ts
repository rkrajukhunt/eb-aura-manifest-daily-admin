import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  daysUntil,
  parseSubscriptionParams,
  rcEventLabel,
  SEGMENT_ORDER_SQL,
  SEGMENT_SQL,
  SUB_SEGMENT_HINTS,
  SUB_SEGMENT_LABELS,
  SUB_SEGMENTS,
} from './subscriptions.ts';

describe('parseSubscriptionParams (#28)', () => {
  it('defaults to every active subscription, page 1', () => {
    assert.deepEqual(parseSubscriptionParams({}), { segment: 'active', page: 1 });
  });

  it('accepts every known segment', () => {
    for (const segment of SUB_SEGMENTS) {
      assert.equal(parseSubscriptionParams({ segment }).segment, segment);
    }
  });

  it('falls back on anything unexpected rather than erroring', () => {
    assert.deepEqual(
      parseSubscriptionParams({ segment: "trial'; drop table users; --", page: '-2' }),
      { segment: 'active', page: 1 },
    );
    assert.equal(parseSubscriptionParams({ page: '2.5' }).page, 1);
    assert.equal(parseSubscriptionParams({ page: '3' }).page, 3);
    assert.equal(parseSubscriptionParams({ segment: ['billing', 'trial'] }).segment, 'billing');
  });
});

describe('segment definitions', () => {
  it('every segment has a label, a hint, a filter and a stable sort', () => {
    for (const segment of SUB_SEGMENTS) {
      assert.ok(SUB_SEGMENT_LABELS[segment]);
      assert.ok(SUB_SEGMENT_HINTS[segment]);
      assert.ok(SEGMENT_SQL[segment]);
      // The user id tie-breaker keeps rows from repeating across pages.
      assert.match(SEGMENT_ORDER_SQL[segment], /r\.user_id$/);
    }
  });

  it('keeps test accounts out of every customer segment', () => {
    for (const segment of SUB_SEGMENTS.filter((s) => s !== 'test')) {
      assert.doesNotMatch(SEGMENT_SQL[segment], /'test'/);
    }
    assert.equal(SEGMENT_SQL.test, `r.plan = 'test'`);
  });
});

describe('rcEventLabel', () => {
  it('names the RevenueCat events support reads most', () => {
    assert.equal(rcEventLabel('BILLING_ISSUE'), 'Billing issue');
    assert.equal(rcEventLabel('CANCELLATION'), 'Cancelled');
    assert.equal(rcEventLabel('RENEWAL'), 'Renewed');
  });

  it('still reads an event it does not know, and nothing for none', () => {
    assert.equal(rcEventLabel('SOME_NEW_EVENT'), 'some new event');
    assert.equal(rcEventLabel(null), null);
  });
});

describe('daysUntil', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');

  it('rounds up to whole days ahead', () => {
    assert.equal(daysUntil('2026-12-01T00:00:00Z', now), 1);
    assert.equal(daysUntil('2026-12-07T12:00:00Z', now), 7);
  });

  it('goes negative once the date is past, and null without one', () => {
    assert.equal(daysUntil('2026-11-28T12:00:00Z', now), -2);
    assert.equal(daysUntil(null, now), null);
    assert.equal(daysUntil('not a date', now), null);
  });
});
