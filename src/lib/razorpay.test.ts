import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isOverdueReport, razorpaySubscriptionUrl } from './razorpay.ts';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

describe('razorpaySubscriptionUrl', () => {
  it('links the Razorpay dashboard page for the subscription', () => {
    assert.equal(
      razorpaySubscriptionUrl('sub_Abc123'),
      'https://dashboard.razorpay.com/app/subscriptions/sub_Abc123',
    );
  });
});

describe('isOverdueReport', () => {
  it('flags a pending report older than 12 hours', () => {
    assert.equal(isOverdueReport({ status: 'pending', created_at: hoursAgo(13) }, NOW), true);
  });
  it('leaves a recent pending report alone', () => {
    assert.equal(isOverdueReport({ status: 'pending', created_at: hoursAgo(11) }, NOW), false);
  });
  it('never flags reported or failed rows', () => {
    assert.equal(isOverdueReport({ status: 'reported', created_at: hoursAgo(48) }, NOW), false);
    assert.equal(isOverdueReport({ status: 'failed', created_at: hoursAgo(48) }, NOW), false);
  });
  it('ignores an unreadable date', () => {
    assert.equal(isOverdueReport({ status: 'pending', created_at: 'nope' }, NOW), false);
  });
});
