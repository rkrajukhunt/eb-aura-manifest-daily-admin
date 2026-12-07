import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';

import { groupsFor, REFRESH_GROUPS } from './refresh-groups.ts';

describe('groupsFor', () => {
  it('maps page query names to the cache groups behind them', () => {
    assert.deepEqual(groupsFor(['overview']), [
      'overview',
      'device-breakdown',
      'ai-cost-summary',
      'install-sources',
      'install-countries',
      'user-sources',
      'link-clicks',
    ]);
    assert.deepEqual(groupsFor(['support', 'users']), ['support', 'web-support', 'users']);
  });

  it('ignores unknown, inherited and non-string names', () => {
    assert.deepEqual(groupsFor(['nope', 'toString', '__proto__', 42, null]), []);
  });

  it('dedupes groups', () => {
    assert.deepEqual(groupsFor(['jobs', 'jobs']), ['jobs']);
  });
});

describe('REFRESH_GROUPS covers the code', () => {
  const src = new URL('../', import.meta.url);

  it('has an entry for every page query name', () => {
    const names = new Set<string>();
    for (const file of readdirSync(new URL('queries/', src))) {
      const text = readFileSync(new URL(`queries/${file}`, src), 'utf8');
      for (const m of text.matchAll(/queryKey: \['([\w-]+)'/g)) names.add(m[1]!);
      for (const m of text.matchAll(/pageQuery<[^(]*?>\(\s*'([\w-]+)'/gs)) names.add(m[1]!);
    }
    assert.ok(names.size >= 10, `found only ${[...names].join(', ')}`);
    for (const name of names) assert.ok(name in REFRESH_GROUPS, `no refresh groups for "${name}"`);
  });

  it('names every server cache group under some page', () => {
    const groups = new Set(Object.values(REFRESH_GROUPS).flat() as string[]);
    for (const file of ['lib/queries.ts', 'lib/ads-queries.ts']) {
      const text = readFileSync(new URL(file, src), 'utf8');
      for (const m of text.matchAll(/cachedQuery\(\s*[`']([\w-]+)/g)) {
        assert.ok(groups.has(m[1]!), `cache group "${m[1]}" (${file}) is not refreshable`);
      }
    }
  });
});
