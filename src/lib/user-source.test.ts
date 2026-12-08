import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { USER_SOURCES, userSource, userSourceSql } from './user-source.ts';

describe('userSource', () => {
  it('names the app from a Meta ad or a download link', () => {
    assert.equal(userSource('instagram'), 'instagram');
    assert.equal(userSource('messenger'), 'facebook');
    assert.equal(userSource('tiktok'), 'tiktok');
    assert.equal(userSource('other_link'), 'other_link');
  });

  it('reads a plain store install as the store, and nothing as unknown', () => {
    assert.equal(userSource('play_store'), 'store');
    assert.equal(userSource('direct'), 'store');
    assert.equal(userSource(null), null);
    assert.equal(userSource('myspace'), null);
  });

  it('builds the same mapping in SQL', () => {
    const sql = userSourceSql('ia.app');
    assert.ok(sql.includes(`when ia.app = 'messenger' then 'facebook'`));
    for (const source of USER_SOURCES) assert.ok(sql.includes(`then '${source}'`));
  });
});
