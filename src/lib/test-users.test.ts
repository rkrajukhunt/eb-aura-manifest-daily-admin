import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseAdminApiConfig } from './env.ts';
import {
  chunk,
  confirmMatches,
  confirmPhrase,
  describeCounts,
  optionsFor,
  parseTestUserParams,
  problemFrom,
  SETUP_STEP_IDS,
  SETUP_STEPS,
  setupGuide,
  totalRows,
} from './test-users.ts';

const SECRET = 'a'.repeat(32);

describe('parseAdminApiConfig', () => {
  it('is optional: both unset is fine', () => {
    assert.equal(parseAdminApiConfig({}).ok, true);
  });

  it('accepts https and localhost http', () => {
    for (const url of [
      'https://api.example.com',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]) {
      assert.equal(
        parseAdminApiConfig({ ADMIN_API_URL: url, ADMIN_API_SECRET: SECRET }).ok,
        true,
        url,
      );
    }
  });

  it('refuses plain http to a real host (the secret would travel in clear)', () => {
    assert.equal(
      parseAdminApiConfig({ ADMIN_API_URL: 'http://api.example.com', ADMIN_API_SECRET: SECRET }).ok,
      false,
    );
  });

  it('needs both values together, and a long secret', () => {
    assert.equal(parseAdminApiConfig({ ADMIN_API_URL: 'https://api.example.com' }).ok, false);
    assert.equal(parseAdminApiConfig({ ADMIN_API_SECRET: SECRET }).ok, false);
    assert.equal(
      parseAdminApiConfig({ ADMIN_API_URL: 'https://api.example.com', ADMIN_API_SECRET: 'short' })
        .ok,
      false,
    );
  });

  it('reports problems by name only, never the value', () => {
    const result = parseAdminApiConfig({
      ADMIN_API_URL: 'https://x.test',
      ADMIN_API_SECRET: 'tiny-secret',
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.ok(result.problems.every((p) => !p.includes('tiny-secret')));
  });
});

describe('test user helpers', () => {
  it('chunks ids in order, 5 per request by default', () => {
    const ids = Array.from({ length: 23 }, (_, i) => String(i));
    const chunks = chunk(ids);
    assert.deepEqual(
      chunks.map((c) => c.length),
      [5, 5, 5, 5, 3],
    );
    assert.deepEqual(chunks.flat(), ids);
    assert.deepEqual(chunk([]), []);
    assert.throws(() => chunk(ids, 0));
  });

  it('matches the backend confirmation phrase exactly', () => {
    assert.equal(confirmPhrase('delete', 7), 'DELETE 7 USERS');
    assert.equal(confirmPhrase('reset', 1), 'RESET 1 USER');
    assert.equal(confirmMatches('  DELETE 7 USERS ', 'DELETE 7 USERS'), true);
    assert.equal(confirmMatches('delete 7 users', 'DELETE 7 USERS'), false);
    assert.equal(confirmMatches('DELETE 7 USERS', null), false);
  });

  it('sends only the options of the chosen mode', () => {
    const all = { llmUsage: true, installs: true, revenueCat: true };
    assert.deepEqual(optionsFor('delete', all), {
      llmUsage: true,
      installs: true,
      revenueCat: false,
    });
    assert.deepEqual(optionsFor('reset', all), {
      llmUsage: false,
      installs: false,
      revenueCat: true,
    });
  });

  it('describes non-zero counts in deletion order with labels', () => {
    assert.deepEqual(
      describeCounts({ profiles: 1, generation_jobs: 4, favorites: 0, mystery: 2 }),
      [
        { label: 'Generation jobs', count: 4 },
        { label: 'Profile', count: 1 },
        { label: 'mystery', count: 2 },
      ],
    );
    assert.equal(totalRows({ counts: { profiles: 1, moments: 3 }, storageFiles: 6 }), 10);
  });

  it('validates page params, falling back to defaults', () => {
    assert.deepEqual(parseTestUserParams({}), { filter: 'all', page: 1 });
    assert.deepEqual(parseTestUserParams({ filter: 'internal', page: '3' }), {
      filter: 'internal',
      page: 3,
    });
    assert.deepEqual(parseTestUserParams({ filter: 'drop table', page: '-1' }), {
      filter: 'all',
      page: 1,
    });
  });
});

describe('setup checklist', () => {
  it('maps each failure to the step to do now', () => {
    const step = (status: number, reason: string | null = null) =>
      setupGuide(problemFrom(status, reason)).current;
    assert.equal(step(0, 'not_configured'), 'admin-env');
    assert.equal(step(0, 'unreachable'), 'admin-env');
    assert.equal(step(404), 'deploy');
    assert.equal(step(401), 'backend-secret');
    assert.equal(step(500), 'deploy');
    assert.equal(step(429), null);
    assert.equal(step(400), null);
  });

  it('has every step once, in order, and a guide for every problem', () => {
    assert.deepEqual(
      SETUP_STEPS.map((s) => s.id),
      [...SETUP_STEP_IDS],
    );
    for (const p of [
      'unset',
      'invalid',
      'unreachable',
      'not_deployed',
      'unauthorized',
      'server_error',
      'rate_limited',
      'other',
    ] as const) {
      const guide = setupGuide(p);
      assert.ok(guide.title.length > 0 && guide.summary.length > 0, p);
    }
  });
});
