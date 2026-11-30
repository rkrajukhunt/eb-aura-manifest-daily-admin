import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { listParamChanges, unlessDefault, urlWithoutDefaults } from './url-state.ts';

describe('listParamChanges', () => {
  it('goes back to page 1 when a filter changes', () => {
    assert.deepEqual(listParamChanges(['q', 'page'], { q: 'ana' }), { page: null, q: 'ana' });
  });

  it('keeps an explicit page change', () => {
    assert.deepEqual(listParamChanges(['q', 'page'], { page: '3' }), { page: '3' });
  });

  it('removes empty values instead of writing them', () => {
    assert.deepEqual(listParamChanges(['q', 'page'], { q: '', page: undefined }), {
      q: null,
      page: null,
    });
  });

  it('leaves page alone on pages without one', () => {
    assert.deepEqual(listParamChanges(['range'], { range: '30d' }), { range: '30d' });
  });
});

describe('unlessDefault', () => {
  it('drops the default and keeps anything else', () => {
    assert.equal(unlessDefault('7d', '7d'), null);
    assert.equal(unlessDefault('30d', '7d'), '30d');
  });
});

describe('urlWithoutDefaults', () => {
  const parse = (raw: Record<string, string | string[] | undefined>) => ({
    range: typeof raw.range === 'string' ? raw.range : '7d',
    page: Number(raw.page ?? 1),
    system: raw.system === '1',
  });
  const toUrl = urlWithoutDefaults(parse);

  it('leaves out every value equal to an empty URL', () => {
    assert.deepEqual(toUrl({ range: '7d', page: 1, system: false }), {});
  });

  it('keeps the values that differ', () => {
    assert.deepEqual(toUrl({ range: '30d', page: 2, system: true }), {
      range: '30d',
      page: 2,
      system: true,
    });
  });
});
