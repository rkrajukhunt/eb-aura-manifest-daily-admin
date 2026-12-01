import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import {
  cachedQuery,
  groupOf,
  hasCachedQuery,
  invalidateQueryCache,
  MISSING_STORE,
  setPersistentCache,
  tagFor,
  type PersistentCache,
} from './cache.ts';

/** A stand-in for Next's data cache: a map shared across "instances", cleared by group. */
function fakeShared() {
  const data = new Map<string, unknown>();
  const invalidated: (string | null)[] = [];
  const cache: PersistentCache = {
    async read(key, _group, loader) {
      if (!data.has(key)) data.set(key, await loader());
      return data.get(key) as never;
    },
    invalidate(group) {
      invalidated.push(group);
      for (const key of data.keys()) if (group === null || groupOf(key) === group) data.delete(key);
    },
  };
  return { cache, data, invalidated };
}

describe('cachedQuery (memory only)', () => {
  beforeEach(async () => {
    setPersistentCache(null);
    await invalidateQueryCache();
  });

  it('keeps serving a read until it is invalidated', async () => {
    let calls = 0;
    const loader = async () => ++calls;

    assert.equal(await cachedQuery('k1', loader), 1);
    assert.equal(await cachedQuery('k1', loader), 1);
    assert.equal(await cachedQuery('k1', loader), 1);
    assert.equal(calls, 1);
    assert.equal(hasCachedQuery('k1'), true);
  });

  it('deduplicates concurrent misses', async () => {
    let calls = 0;
    const loader = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 15));
      return 'ok';
    };

    const [a, b] = await Promise.all([cachedQuery('k2', loader), cachedQuery('k2', loader)]);
    assert.equal(a, 'ok');
    assert.equal(b, 'ok');
    assert.equal(calls, 1);
  });

  it('does not cache a failed read', async () => {
    let calls = 0;
    const loader = async () => {
      calls++;
      if (calls === 1) throw new Error('db down');
      return 'ok';
    };
    await assert.rejects(cachedQuery('k3', loader), /db down/);
    assert.equal(await cachedQuery('k3', loader), 'ok');
    assert.equal(calls, 2);
  });

  it('fresh=true reads the database without touching the cache', async () => {
    let calls = 0;
    const loader = async () => ++calls;

    assert.equal(await cachedQuery('users:1', loader), 1);
    assert.equal(await cachedQuery('users:1', loader, { fresh: true }), 2);
    assert.equal(await cachedQuery('users:1', loader), 1);
  });

  it('invalidates one group only', async () => {
    let calls = 0;
    const loader = async () => ++calls;

    await cachedQuery('users:{"page":1}', loader);
    await cachedQuery('users:{"page":2}', loader);
    await cachedQuery('user-data:abc', loader);
    await cachedQuery('overview', loader);

    await invalidateQueryCache('users');
    assert.equal(hasCachedQuery('users:{"page":1}'), false);
    assert.equal(hasCachedQuery('users:{"page":2}'), false);
    // "users" is not a prefix match for "user-data" or anything else.
    assert.equal(hasCachedQuery('user-data:abc'), true);
    assert.equal(hasCachedQuery('overview'), true);
    assert.equal(await cachedQuery('overview', loader), 4);
    assert.equal(calls, 4);
  });
});

describe('cachedQuery (shared data cache)', () => {
  it('serves another instance from the shared cache, and Refresh clears it there too', async () => {
    const shared = fakeShared();
    setPersistentCache(shared.cache);
    await invalidateQueryCache();
    let calls = 0;
    const loader = async () => ++calls;

    assert.equal(await cachedQuery('jobs:{}', loader), 1);
    // A cold instance: empty process memory, same shared cache. No DB read.
    globalThis.__auraAdminQueryCache = undefined;
    setPersistentCache(shared.cache);
    assert.equal(await cachedQuery('jobs:{}', loader), 1);
    assert.equal(calls, 1);

    await invalidateQueryCache('jobs');
    assert.deepEqual(shared.invalidated.at(-1), 'jobs');
    assert.equal(await cachedQuery('jobs:{}', loader), 2);
  });

  it('falls back to memory where there is no data cache', async () => {
    setPersistentCache({
      read: async () => MISSING_STORE,
      invalidate: () => {
        throw new Error('not in a request');
      },
    });
    await invalidateQueryCache();
    let calls = 0;
    const loader = async () => ++calls;
    assert.equal(await cachedQuery('funnel:7d', loader), 1);
    assert.equal(await cachedQuery('funnel:7d', loader), 1);
    await invalidateQueryCache('funnel');
    assert.equal(await cachedQuery('funnel:7d', loader), 2);
  });
});

describe('cache keys', () => {
  it('groups by the part before the first colon and tags by group', () => {
    assert.equal(groupOf('users:{"q":"a:b"}'), 'users');
    assert.equal(groupOf('overview'), 'overview');
    assert.equal(groupOf('web-support:'), 'web-support');
    assert.equal(tagFor('users'), 'aura-admin:users');
  });
});
