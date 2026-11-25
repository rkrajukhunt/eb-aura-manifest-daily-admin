import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isAppleRelay, replyTarget, webCategoryLabel } from './support.ts';

describe('webCategoryLabel', () => {
  it('names each website topic, and passes an unknown one through', () => {
    assert.equal(webCategoryLabel('billing'), 'Billing & subscriptions');
    assert.equal(webCategoryLabel('feedback'), 'Feedback & ideas');
    assert.equal(webCategoryLabel('something-new'), 'something-new');
  });
});

describe('replyTarget', () => {
  it('uses the email she typed in the form', () => {
    assert.deepEqual(replyTarget({ reply_email: 'typed@x.com', account_email: 'login@x.com' }), {
      email: 'typed@x.com',
      source: 'typed',
    });
  });

  it('falls back to her sign-in email when she left the field blank', () => {
    assert.deepEqual(replyTarget({ reply_email: null, account_email: 'login@x.com' }), {
      email: 'login@x.com',
      source: 'account',
    });
    assert.deepEqual(replyTarget({ reply_email: '  ', account_email: 'login@x.com' }), {
      email: 'login@x.com',
      source: 'account',
    });
  });

  it('has no address for an anonymous account with a blank field', () => {
    assert.equal(replyTarget({ reply_email: null, account_email: null }), null);
  });
});

describe('isAppleRelay', () => {
  it('spots Apple "Hide My Email" addresses, in any case', () => {
    assert.equal(isAppleRelay('abc123@privaterelay.appleid.com'), true);
    assert.equal(isAppleRelay('ABC@PrivateRelay.AppleID.com'), true);
  });

  it('leaves ordinary addresses and missing ones alone', () => {
    assert.equal(isAppleRelay('her@icloud.com'), false);
    assert.equal(isAppleRelay(null), false);
    assert.equal(isAppleRelay(undefined), false);
  });
});
