import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { countLine, goalLabel, momentTypeLabel, parseFeedbackParams } from './feedback.ts';

describe('parseFeedbackParams (moment feedback page)', () => {
  it('defaults to 30 days and accepts only known ranges', () => {
    assert.deepEqual(parseFeedbackParams({}), { range: '30d' });
    assert.deepEqual(parseFeedbackParams({ range: '7d' }), { range: '7d' });
    assert.deepEqual(parseFeedbackParams({ range: '90d' }), { range: '90d' });
    assert.deepEqual(parseFeedbackParams({ range: ['7d', '90d'] }), { range: '7d' });
    assert.deepEqual(parseFeedbackParams({ range: '1y' }), { range: '30d' });
  });
});

describe('labels', () => {
  it('names moment types and passes unknown ones through', () => {
    assert.equal(momentTypeLabel('ondemand'), 'Manifest');
    assert.equal(momentTypeLabel('daily'), 'Daily');
    assert.equal(momentTypeLabel('winback'), 'Win-back');
    assert.equal(momentTypeLabel('new_kind'), 'new kind');
    assert.equal(momentTypeLabel(null), 'Unknown type');
  });

  it('names goals, and says when there is none', () => {
    assert.equal(goalLabel('calm'), 'Calm');
    assert.equal(goalLabel(null), 'No goal');
    assert.equal(goalLabel('health'), 'health');
  });
});

describe('countLine', () => {
  it('counts notes and says when the list is cut', () => {
    assert.equal(countLine(1, 1), '1 note');
    assert.equal(countLine(0, 0), '0 notes');
    assert.equal(countLine(250, 200), '250 notes (showing the newest 200)');
  });
});
