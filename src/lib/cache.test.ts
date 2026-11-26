import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { cachedQuery, hasCachedQuery, invalidateQueryCache } from './cache.ts';

describe('cachedQuery', () => {
  beforeEach(() => {
    invalidateQueryCache();
  });

  it('serves fresh hits without calling loader again', async () => {
    let calls = 0;
    const loader = async () => ++calls;

    assert.equal(await cachedQuery('k1', loader, { freshMs: 10_000 }), 1);
    assert.equal(await cachedQuery('k1', loader, { freshMs: 10_000 }), 1);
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

  it('returns stale value immediately while refreshing in background', async () => {
    let calls = 0;
    const loader = async () => {
      calls++;
      return `v${calls}`;
    };

    assert.equal(await cachedQuery('k3', loader, { freshMs: 0, staleMs: 10_000 }), 'v1');
    // Expired freshMs (0ms) -> serves stale v1 while triggering v2 in background
    const second = await cachedQuery('k3', loader, { freshMs: 0, staleMs: 10_000 });
    assert.equal(second, 'v1');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(calls, 2);
    // Now v2 is cached
    assert.equal(await cachedQuery('k3', loader, { freshMs: 10_000, staleMs: 10_000 }), 'v2');
  });

  it('bypasses cache when fresh=true and invalidates by prefix', async () => {
    let calls = 0;
    const loader = async () => ++calls;

    assert.equal(await cachedQuery('users:1', loader), 1);
    assert.equal(await cachedQuery('users:1', loader, { fresh: true }), 2);
    assert.equal(await cachedQuery('overview', loader), 3);

    invalidateQueryCache('users:');
    assert.equal(hasCachedQuery('users:1'), false);
    assert.equal(hasCachedQuery('overview'), true);
  });
});
