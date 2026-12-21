import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isOverdueReport,
  razorpaySubscriptionUrl,
  webhookEntityIds,
  webhookFailureNeedsAttention,
  webhookFailureStateLabel,
} from './razorpay.ts';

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

describe('webhook failures', () => {
  const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

  it('flags a given-up row, whatever its age', () => {
    assert.equal(webhookFailureNeedsAttention({ status: 'failed', created_at: ago(0) }, NOW), true);
  });
  it('flags a pending row older than an hour, not a fresh one', () => {
    assert.equal(
      webhookFailureNeedsAttention({ status: 'pending', created_at: ago(2) }, NOW),
      true,
    );
    assert.equal(
      webhookFailureNeedsAttention({ status: 'pending', created_at: ago(0.5) }, NOW),
      false,
    );
  });
  it('never flags a resolved row, and ignores an unreadable date', () => {
    assert.equal(webhookFailureNeedsAttention({ status: 'done', created_at: ago(99) }, NOW), false);
    assert.equal(webhookFailureNeedsAttention({ status: 'pending', created_at: 'x' }, NOW), false);
  });
  it('collects the subject and the body ids once', () => {
    assert.deepEqual(
      webhookEntityIds('sub_1', {
        payload: {
          subscription: { entity: { id: 'sub_1' } },
          payment: { entity: { id: 'pay_9' } },
        },
      }),
      ['sub_1', 'pay_9'],
    );
    assert.deepEqual(webhookEntityIds(null, null), []);
    assert.deepEqual(webhookEntityIds(null, { payload: 'nope' }), []);
  });
  it('labels the state', () => {
    assert.equal(webhookFailureStateLabel({ status: 'failed' }), 'Given up');
    assert.equal(webhookFailureStateLabel({ status: 'done' }), 'Resolved');
    assert.equal(webhookFailureStateLabel({ status: 'pending' }), 'Retrying');
  });
});
