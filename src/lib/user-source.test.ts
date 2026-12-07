import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { userSource, userSourceSql } from './user-source.ts';

describe('userSource', () => {
  it('takes a referrer that names an app first', () => {
    assert.deepEqual(userSource('instagram', 'tiktok'), { source: 'instagram', basis: 'referrer' });
    assert.deepEqual(userSource('messenger', null), { source: 'facebook', basis: 'referrer' });
    assert.deepEqual(userSource('tiktok', null), { source: 'tiktok', basis: 'referrer' });
  });

  it('prefers her answer over a referrer that only says the store', () => {
    assert.deepEqual(userSource('play_store', 'instagram'), {
      source: 'instagram',
      basis: 'answer',
    });
    assert.deepEqual(userSource(null, 'app_store'), { source: 'store', basis: 'answer' });
    assert.deepEqual(userSource(null, 'friend'), { source: 'friend', basis: 'answer' });
  });

  it('falls back to the plain referrer, then unknown', () => {
    assert.deepEqual(userSource('play_store', null), { source: 'store', basis: 'referrer' });
    assert.deepEqual(userSource('direct', null), { source: 'store', basis: 'referrer' });
    assert.deepEqual(userSource('other_link', null), { source: 'other', basis: 'referrer' });
    assert.equal(userSource(null, null), null);
    assert.equal(userSource(null, 'myspace'), null);
  });

  it('builds SQL in the same order: referrer apps, then the answer, then the fallback', () => {
    const sql = userSourceSql('ia.app', 'hf.heard_from');
    const referrer = sql.indexOf(`when ia.app = 'instagram'`);
    const answer = sql.indexOf(`when hf.heard_from = 'instagram'`);
    const fallback = sql.indexOf(`when ia.app = 'play_store'`);
    assert.ok(referrer >= 0 && referrer < answer && answer < fallback);
  });
});
