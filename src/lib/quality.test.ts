import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseQualityParams, qaRuleLabel } from './quality.ts';

describe('parseQualityParams (#28)', () => {
  it('defaults to the last 30 days', () => {
    assert.deepEqual(parseQualityParams({}), { range: '30d' });
  });

  it('accepts the known ranges and nothing else', () => {
    assert.deepEqual(parseQualityParams({ range: '7d' }), { range: '7d' });
    assert.deepEqual(parseQualityParams({ range: ['90d', '7d'] }), { range: '90d' });
    assert.deepEqual(parseQualityParams({ range: "30d'; --" }), { range: '30d' });
  });
});

describe('qaRuleLabel', () => {
  it('turns a rule id into a heading', () => {
    assert.equal(qaRuleLabel('banned_phrase'), 'Banned phrase');
    assert.equal(qaRuleLabel('too-long'), 'Too long');
    assert.equal(qaRuleLabel('tone'), 'Tone');
  });

  it('keeps an odd id readable', () => {
    assert.equal(qaRuleLabel('__'), '__');
  });
});
