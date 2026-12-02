import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { armLabel, parseRatingParams, platformLabel, promptRate } from './ratings.ts';

describe('parseRatingParams (store rating page)', () => {
  it('defaults to 30 days and accepts only known ranges', () => {
    assert.deepEqual(parseRatingParams({}), { range: '30d' });
    assert.deepEqual(parseRatingParams({ range: '90d' }), { range: '90d' });
    assert.deepEqual(parseRatingParams({ range: ['7d', '30d'] }), { range: '7d' });
    assert.deepEqual(parseRatingParams({ range: 'all' }), { range: '30d' });
  });
});

describe('labels', () => {
  it('names both arms and passes unknown ones through', () => {
    assert.equal(armLabel('control'), 'Control: after the 2nd moment');
    assert.equal(armLabel('first'), 'Test: after the 1st moment');
    assert.equal(armLabel('other'), 'other');
    assert.equal(platformLabel('ios'), 'iPhone / iPad');
    assert.equal(platformLabel('android'), 'Android');
  });
});

describe('promptRate', () => {
  it('is people asked over people counted, and null with nobody counted', () => {
    assert.equal(promptRate(5, 10), 0.5);
    assert.equal(promptRate(0, 4), 0);
    assert.equal(promptRate(0, 0), null);
  });
});
