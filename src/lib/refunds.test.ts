import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatMoney,
  refundNotes,
  refundOrderLink,
  refundPercent,
  type RefundQuote,
} from './refunds.ts';

const quote: RefundQuote = {
  store: 'play_store',
  productId: 'aura_premium_weekly',
  orderId: 'GPA.1-2..5',
  currency: 'INR',
  paid: 149,
  amountSource: 'payment',
  refunded: 0,
  fullyRefunded: false,
  periodStart: '2027-01-01T00:00:00Z',
  periodEnd: '2027-01-08T00:00:00Z',
  accessEnds: '2027-01-08T00:00:00Z',
  state: 'refundable',
  refundable: 106.43,
  totalDays: 7,
  usedDays: 2,
  leftDays: 5,
  accessActive: true,
};

describe('formatMoney', () => {
  it('prints the currency, and survives an unknown one', () => {
    assert.equal(formatMoney(142.14, 'INR'), '₹142.14');
    assert.equal(formatMoney(5, '??'), '?? 5.00');
  });
});

describe('refundOrderLink', () => {
  it('opens the order where the refund is made', () => {
    assert.match(
      refundOrderLink(quote)!.url,
      /play\.google\.com\/console\/.*\/orders\/GPA\.1-2\.\.5$/,
    );
    assert.equal(
      refundOrderLink({ ...quote, store: 'razorpay', orderId: 'pay_1' })!.url,
      'https://dashboard.razorpay.com/app/payments/pay_1',
    );
  });
  it('has none for Apple or a missing order', () => {
    assert.equal(refundOrderLink({ ...quote, store: 'app_store' }), null);
    assert.equal(refundOrderLink({ ...quote, orderId: null }), null);
  });
});

describe('refundPercent', () => {
  it('is the share of the payment to give back', () => {
    assert.equal(refundPercent(quote), 71.43);
  });
  it('is empty when there is nothing to refund', () => {
    assert.equal(refundPercent({ ...quote, state: 'refunded', refundable: 0 }), null);
    assert.equal(refundPercent({ ...quote, refundable: 0 }), null);
  });
});

describe('refundNotes', () => {
  it('warns when the money is back but Premium is still on', () => {
    const refunded = { ...quote, state: 'refunded' as const, refundable: 0 };
    assert.match(refundNotes(refunded)[0]!, /Premium is still on/);
    assert.deepEqual(refundNotes({ ...refunded, accessActive: false }), []);
  });
  it('marks an amount that is only the plan price', () => {
    assert.match(refundNotes({ ...quote, amountSource: 'list_price' })[0]!, /plan price/);
  });
  it('says only Apple refunds App Store payments', () => {
    const notes = refundNotes({ ...quote, store: 'app_store', amountSource: 'list_price' });
    assert.ok(notes.some((n) => n.startsWith('Only Apple')));
  });
});
