import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  artifactLabel,
  errorKind,
  errorLabel,
  JOB_FILTER_SQL,
  JOB_FILTERS,
  jobUrlParams,
  parseJobParams,
  qaRules,
  STUCK_AFTER_MINUTES,
} from './jobs.ts';

describe('parseJobParams (#28)', () => {
  it('defaults to every job in the last 7 days', () => {
    assert.deepEqual(parseJobParams({}), { range: '7d', filter: 'all', artifact: 'all', page: 1 });
  });

  it('accepts valid values', () => {
    assert.deepEqual(
      parseJobParams({ range: '24h', filter: 'stuck', artifact: 'letter', page: '2' }),
      { range: '24h', filter: 'stuck', artifact: 'letter', page: 2 },
    );
  });

  it('falls back on anything unexpected rather than erroring', () => {
    assert.deepEqual(
      parseJobParams({
        range: '1y',
        filter: "failed' or 1=1",
        artifact: 'crisis_check',
        page: '0',
      }),
      { range: '7d', filter: 'all', artifact: 'all', page: 1 },
    );
  });

  it('leaves defaults out of the URL', () => {
    assert.deepEqual(jobUrlParams(parseJobParams({})), {
      range: undefined,
      filter: undefined,
      artifact: undefined,
    });
    assert.deepEqual(jobUrlParams(parseJobParams({ range: '30d', filter: 'failed' })), {
      range: '30d',
      filter: 'failed',
      artifact: undefined,
    });
  });
});

describe('filters', () => {
  it('every filter has SQL', () => {
    for (const filter of JOB_FILTERS) assert.ok(JOB_FILTER_SQL[filter]);
  });

  it('"stuck" uses the backend\'s 5-minute stale cutoff', () => {
    assert.equal(STUCK_AFTER_MINUTES, 5);
    assert.match(JOB_FILTER_SQL.stuck, /interval '5 minutes'/);
  });

  it('counts a QA rejection as a failure', () => {
    assert.match(JOB_FILTER_SQL.failed, /qa_failed/);
  });
});

describe('error codes', () => {
  it('groups every QA rejection under one kind, and lists its rules', () => {
    assert.equal(errorKind('qa:tone,length'), 'qa');
    assert.deepEqual(qaRules('qa:tone, length,'), ['tone', 'length']);
    assert.deepEqual(qaRules('provider_timeout'), []);
    assert.deepEqual(qaRules(null), []);
  });

  it('keeps any other code as its own kind', () => {
    assert.equal(errorKind('openai_http_429'), 'openai_http_429');
    assert.equal(errorKind(null), null);
  });

  it('names the codes in plain words, HTTP codes included', () => {
    assert.equal(errorLabel('qa'), 'Failed quality checks');
    assert.equal(errorLabel('stale_abandoned'), 'Stuck, given up after 5 minutes');
    assert.equal(errorLabel('openai_http_429'), 'OpenAI HTTP 429');
    assert.equal(errorLabel('elevenlabs_http_500'), 'ElevenLabs HTTP 500');
    assert.equal(errorLabel('inworld_http_402'), 'Inworld HTTP 402');
    assert.equal(errorLabel('something_new'), 'something new');
  });

  it('names artifacts, including ones it does not know', () => {
    assert.equal(artifactLabel('ondemand'), 'Manifest');
    assert.equal(artifactLabel('new_kind'), 'new kind');
  });
});
