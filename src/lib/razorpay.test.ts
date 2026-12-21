import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isOverdueReport, razorpaySubscriptionUrl } from './razorpay.ts';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const hoursFromNow = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

describe('razorpaySubscriptionUrl', () => {
  it('links the Razorpay dashboard page for the subscription', () => {
    assert.equal(
      razorpaySubscriptionUrl('sub_Abc123'),
      'https://dashboard.razorpay.com/app/subscriptions/sub_Abc123',
    );
  });
});

describe('isOverdueReport', () => {
  it('flags a pending report within 12 hours of its deadline', () => {
    assert.equal(isOverdueReport({ status: 'pending', due_at: hoursFromNow(11) }, NOW), true);
  });
  it('leaves a pending report far from its deadline alone', () => {
    assert.equal(isOverdueReport({ status: 'pending', due_at: hoursFromNow(13) }, NOW), false);
  });
  it('flags a pending report past its deadline', () => {
    assert.equal(isOverdueReport({ status: 'pending', due_at: hoursFromNow(-1) }, NOW), true);
  });
  it('never flags reported or failed rows', () => {
    assert.equal(isOverdueReport({ status: 'reported', due_at: hoursFromNow(-48) }, NOW), false);
    assert.equal(isOverdueReport({ status: 'failed', due_at: hoursFromNow(-48) }, NOW), false);
  });
  it('ignores an unreadable date', () => {
    assert.equal(isOverdueReport({ status: 'pending', due_at: 'nope' }, NOW), false);
  });
});
