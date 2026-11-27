import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseAuthConfig, parseDbConfig, parseWebDbConfig } from './env.ts';
import { deviceFromUserAgent, formatPercent, initials, relativeTime } from './format.ts';
import {
  isUuid,
  likePattern,
  PAGE_SIZE,
  pageOffset,
  pageRange,
  parseFeedParams,
  parseSupportParams,
  parseUserDataParams,
  parseUserDetailParams,
  parseUserListParams,
  withParams,
} from './params.ts';
import { planStatus } from './plan.ts';
import { createRateLimiter } from './rate-limit.ts';

describe('parseUserListParams', () => {
  it('defaults everything', () => {
    assert.deepEqual(parseUserListParams({}), {
      q: '',
      active: 'all',
      plan: 'all',
      onboarding: 'all',
      sort: 'last_active',
      platform: 'all',
      appBelow: null,
      page: 1,
    });
  });

  it('accepts valid values', () => {
    const p = parseUserListParams({
      q: '  asha ',
      active: '24h',
      plan: 'trial',
      onboarding: 'incomplete',
      sort: 'newest',
      platform: 'android',
      below: 'v1.0.5',
      page: '3',
    });
    assert.deepEqual(p, {
      q: 'asha',
      active: '24h',
      plan: 'trial',
      onboarding: 'incomplete',
      sort: 'newest',
      platform: 'android',
      appBelow: '1.0.5',
      page: 3,
    });
  });

  it('falls back on anything unexpected rather than erroring', () => {
    const p = parseUserListParams({
      active: "24h'; drop table users; --",
      plan: 'platinum',
      sort: 'id desc',
      page: '-4',
    });
    assert.equal(p.active, 'all');
    assert.equal(p.plan, 'all');
    assert.equal(p.sort, 'last_active');
    assert.equal(p.page, 1);
    assert.equal(parseUserListParams({ platform: 'web' }).platform, 'all');
    assert.equal(parseUserListParams({ platform: 'none' }).platform, 'none');
    assert.equal(parseUserListParams({ below: "1.0'; --" }).appBelow, null);
    assert.equal(parseUserListParams({ below: '1.0.5.6.7' }).appBelow, null);
    assert.equal(parseUserListParams({ page: '1e9' }).page, 1);
    assert.equal(parseUserListParams({ page: '2.5' }).page, 1);
  });

  it('takes the first of repeated params and caps the search length', () => {
    assert.equal(parseUserListParams({ active: ['7d', '24h'] }).active, '7d');
    assert.equal(parseUserListParams({ q: 'x'.repeat(500) }).q.length, 200);
  });
});

describe('parseFeedParams', () => {
  it('defaults to the last 24 hours of user actions', () => {
    assert.deepEqual(parseFeedParams({}), {
      window: '24h',
      action: 'all',
      includeSystem: false,
      page: 1,
    });
  });

  it('only accepts known actions', () => {
    assert.equal(parseFeedParams({ action: 'gratitude_written' }).action, 'gratitude_written');
    assert.equal(parseFeedParams({ action: 'nope' }).action, 'all');
    assert.equal(parseFeedParams({ system: '1' }).includeSystem, true);
  });
});

describe('parseSupportParams', () => {
  it('defaults to the app inbox and only accepts "web" as the other source', () => {
    assert.equal(parseSupportParams({}).source, 'app');
    assert.equal(parseSupportParams({ source: 'web' }).source, 'web');
    assert.equal(parseSupportParams({ source: 'evil' }).source, 'app');
    assert.equal(parseSupportParams({ source: ['web', 'app'] }).source, 'web');
  });

  it('trims and caps the search and keeps the page', () => {
    const p = parseSupportParams({ source: 'web', q: `  ${'a'.repeat(300)} `, page: '3' });
    assert.equal(p.q.length, 200);
    assert.equal(p.page, 3);
  });
});

describe('likePattern', () => {
  it('escapes LIKE wildcards so they match literally', () => {
    assert.equal(likePattern('asha'), '%asha%');
    assert.equal(likePattern('50%_off'), '%50\\%\\_off%');
    assert.equal(likePattern('a\\b'), '%a\\\\b%');
  });
});

describe('isUuid / withParams', () => {
  it('recognises user ids', () => {
    assert.equal(isUuid('0b6c1f2e-1111-4222-8333-444455556666'), true);
    assert.equal(isUuid('0b6c1f2e'), false);
  });

  it('builds clean query strings', () => {
    assert.equal(withParams({ q: 'a b', page: 1 }, { page: 2 }), '?q=a+b&page=2');
    assert.equal(withParams({ q: '' }, { system: false }), '');
    assert.equal(withParams({}, { system: true }), '?system=1');
  });
});

describe('planStatus', () => {
  const now = Date.parse('2026-11-12T12:00:00Z');
  const base = { entitlement: 'premium', period_type: 'normal', expires_at: null, lapsed_at: null };

  it('mirrors the backend premium rule', () => {
    assert.equal(planStatus(base, now), 'premium');
    assert.equal(planStatus({ ...base, expires_at: '2026-12-01T00:00:00Z' }, now), 'premium');
    assert.equal(
      planStatus({ ...base, period_type: 'trial', expires_at: '2026-11-14T00:00:00Z' }, now),
      'trial',
    );
    assert.equal(planStatus({ ...base, expires_at: '2026-11-01T00:00:00Z' }, now), 'lapsed');
  });

  it('puts sandbox purchases and internal accounts under Test, whatever the entitlement (#14)', () => {
    assert.equal(planStatus({ ...base, is_sandbox: true }, now), 'test');
    assert.equal(
      planStatus(
        { ...base, period_type: 'trial', expires_at: '2026-11-14T00:00:00Z', is_sandbox: true },
        now,
      ),
      'test',
    );
    assert.equal(
      planStatus(
        { ...base, entitlement: 'free', lapsed_at: '2026-10-01T00:00:00Z', is_sandbox: true },
        now,
      ),
      'test',
    );
    assert.equal(planStatus({ ...base, is_internal: true }, now), 'test');
    assert.equal(planStatus({ ...base, is_sandbox: false, is_internal: false }, now), 'premium');
  });

  it('treats free with a lapse as lapsed, and no row as free', () => {
    assert.equal(
      planStatus({ ...base, entitlement: 'free', lapsed_at: '2026-10-01T00:00:00Z' }, now),
      'lapsed',
    );
    assert.equal(
      planStatus({ entitlement: null, period_type: null, expires_at: null, lapsed_at: null }, now),
      'free',
    );
  });
});

describe('env parsing', () => {
  it('reports missing auth variables by name only', () => {
    const result = parseAuthConfig({});
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.ok(result.problems.some((p) => p.startsWith('ADMIN_PASSWORD')));
      assert.ok(result.problems.some((p) => p.startsWith('ADMIN_SESSION_SECRET')));
    }
  });

  it('rejects weak secrets without echoing them', () => {
    const result = parseAuthConfig({ ADMIN_PASSWORD: 'short', ADMIN_SESSION_SECRET: 'tiny' });
    assert.equal(result.ok, false);
    if (!result.ok)
      assert.ok(result.problems.every((p) => !p.includes('short') || p.startsWith('ADMIN')));
    if (!result.ok) assert.ok(!result.problems.join(' ').includes('tiny'));
  });

  it('treats blank values as unset and applies defaults', () => {
    const auth = parseAuthConfig({
      ADMIN_PASSWORD: 'a long enough password',
      ADMIN_SESSION_SECRET: 'x'.repeat(32),
      ADMIN_SESSION_HOURS: '',
    });
    assert.equal(auth.ok && auth.value.ADMIN_SESSION_HOURS, 12);

    const db = parseDbConfig({
      DATABASE_URL: 'postgresql://u:p@localhost:5432/postgres',
      ADMIN_TIMEZONE: '',
    });
    assert.equal(db.ok && db.value.ADMIN_TIMEZONE, 'UTC');
  });

  it('treats the website database as optional, but validates it when set', () => {
    const unset = parseWebDbConfig({ WEB_DATABASE_URL: '' });
    assert.equal(unset.ok && unset.value.WEB_DATABASE_URL, undefined);
    assert.equal(parseWebDbConfig({}).ok, true);
    assert.equal(parseWebDbConfig({ WEB_DATABASE_URL: 'https://not-postgres' }).ok, false);
    const bad = parseWebDbConfig({ WEB_DATABASE_URL: 'mysql://u:secretpw@h/db' });
    if (!bad.ok) assert.ok(!bad.problems.join(' ').includes('secretpw'));
    assert.equal(
      parseWebDbConfig({ WEB_DATABASE_URL: 'postgresql://u:p@h:5432/postgres' }).ok,
      true,
    );
  });

  it('validates the database URL and time zone', () => {
    assert.equal(parseDbConfig({ DATABASE_URL: 'mysql://nope' }).ok, false);
    assert.equal(
      parseDbConfig({ DATABASE_URL: 'postgres://u:p@h/db', ADMIN_TIMEZONE: 'Mars/Olympus' }).ok,
      false,
    );
    assert.equal(
      parseDbConfig({ DATABASE_URL: 'postgres://u:p@h/db', ADMIN_TIMEZONE: 'Asia/Kolkata' }).ok,
      true,
    );
  });
});

describe('format', () => {
  const now = Date.parse('2026-11-12T12:00:00Z');

  it('relativeTime', () => {
    assert.equal(relativeTime(null, now), 'never');
    assert.equal(relativeTime('2026-11-12T11:59:40Z', now), 'just now');
    assert.equal(relativeTime('2026-11-12T11:55:00Z', now), '5m ago');
    assert.equal(relativeTime('2026-11-12T09:00:00Z', now), '3h ago');
    assert.equal(relativeTime('2026-11-10T12:00:00Z', now), '2d ago');
    assert.equal(relativeTime('2026-07-12T12:00:00Z', now), '4mo ago');
  });

  it('formatPercent', () => {
    assert.equal(formatPercent(1, 0), '—');
    assert.equal(formatPercent(1, 3), '33%');
    assert.equal(formatPercent(1, 40), '2.5%');
  });

  it('initials and devices', () => {
    assert.equal(initials('Asha Rao', null), 'AR');
    assert.equal(initials(null, 'dev.tester@example.com'), 'DT');
    assert.equal(initials(null, null), '?');
    assert.equal(deviceFromUserAgent('Aura/15 CFNetwork/1568 Darwin/24.0.0'), 'iPhone');
    assert.equal(deviceFromUserAgent('okhttp/4.12.0'), 'Android');
    assert.equal(deviceFromUserAgent(null), 'Unknown device');
  });
});

describe('rate limiter', () => {
  it('blocks after the limit and recovers after the window', () => {
    const limiter = createRateLimiter(3, 1000);
    assert.equal(limiter.attempt('ip', 0), true);
    assert.equal(limiter.attempt('ip', 1), true);
    assert.equal(limiter.attempt('ip', 2), true);
    assert.equal(limiter.attempt('ip', 3), false);
    assert.ok(limiter.retryAfterMs('ip', 3) > 0);
    assert.equal(limiter.attempt('ip', 1001), true);
  });

  it('reset clears a key; keys are independent', () => {
    const limiter = createRateLimiter(1, 1000);
    limiter.attempt('a', 0);
    assert.equal(limiter.attempt('a', 1), false);
    assert.equal(limiter.attempt('b', 1), true);
    limiter.reset('a');
    assert.equal(limiter.attempt('a', 2), true);
  });
});

describe('parseUserDetailParams (#64)', () => {
  it('starts every list on page 1', () => {
    assert.deepEqual(parseUserDetailParams({}), { timeline: 1, jobs: 1, sessions: 1, devices: 1 });
  });

  it('reads each list from its own param, so paging one keeps the others', () => {
    assert.deepEqual(parseUserDetailParams({ timeline: '3', jobs: '2', page: '9' }), {
      timeline: 3,
      jobs: 2,
      sessions: 1,
      devices: 1,
    });
  });

  it('falls back to page 1 on anything that is not a sane page number', () => {
    const p = parseUserDetailParams({
      timeline: '-1',
      jobs: '2.5',
      sessions: '1; drop table users',
      devices: '1e9',
    });
    assert.deepEqual(p, { timeline: 1, jobs: 1, sessions: 1, devices: 1 });
    assert.equal(parseUserDetailParams({ jobs: ['4', '7'] }).jobs, 4);
  });
});

describe('parseUserDataParams (#64)', () => {
  it('reads all five lists independently', () => {
    assert.deepEqual(
      parseUserDataParams({ answers: '2', memories: '5', moments: '0', other: '3' }),
      { answers: 2, memories: 5, gratitude: 1, affirmations: 1, moments: 1 },
    );
  });
});

describe('page boundaries (#64)', () => {
  it('skips whole pages', () => {
    assert.equal(pageOffset(1), 0);
    assert.equal(pageOffset(3), 2 * PAGE_SIZE);
    assert.equal(pageOffset(2, 10), 10);
  });

  it('first page', () => {
    assert.deepEqual(pageRange(1, 120), { from: 1, to: 50, pages: 3, pastEnd: false });
  });

  it('last page is partial and reaches the oldest row', () => {
    assert.deepEqual(pageRange(3, 120), { from: 101, to: 120, pages: 3, pastEnd: false });
    assert.deepEqual(pageRange(2, 100), { from: 51, to: 100, pages: 2, pastEnd: false });
  });

  it('out-of-range page says so instead of a nonsense range', () => {
    assert.deepEqual(pageRange(4, 120), { from: 0, to: 0, pages: 3, pastEnd: true });
  });

  it('an empty list is one empty page, never past the end', () => {
    assert.deepEqual(pageRange(1, 0), { from: 0, to: 0, pages: 1, pastEnd: false });
    assert.deepEqual(pageRange(5, 0), { from: 0, to: 0, pages: 1, pastEnd: false });
  });
});
