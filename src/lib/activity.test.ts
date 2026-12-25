import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ACTION_KEYS,
  ACTIONS,
  activityUnionSql,
  actionInfo,
  APP_SUBSCRIPTION_EVENTS,
  describeAction,
  isActionKey,
} from './activity.ts';

const sources = (sql: string) => sql.split('\nunion all\n');
const placeholders = (sql: string) => new Set(sql.match(/\$\d+/g) ?? []);

describe('activityUnionSql', () => {
  it('without filters, binds nothing', () => {
    const sql = activityUnionSql({ includeSystem: false });
    assert.equal(placeholders(sql).size, 0);
  });

  it('every source filters out rows with no timestamp', () => {
    for (const source of sources(activityUnionSql({ includeSystem: true }))) {
      assert.match(source, / is not null/);
    }
  });

  it('applies the since and user filters to EVERY source', () => {
    const sql = activityUnionSql({ includeSystem: true, sinceParam: 3, userParam: 7 });
    assert.deepEqual([...placeholders(sql)].sort(), ['$3', '$7']);
    for (const source of sources(sql)) {
      assert.match(source, />= \$3::timestamptz/);
      assert.match(source, /= \$7::uuid/);
    }
  });

  it('user-only mode leaves out the system sources', () => {
    const userOnly = activityUnionSql({ includeSystem: false });
    const all = activityUnionSql({ includeSystem: true });
    assert.ok(sources(all).length > sources(userOnly).length);
    assert.doesNotMatch(userOnly, /'notification_sent'/);
    assert.doesNotMatch(userOnly, /'subscription_store'/);
    assert.doesNotMatch(userOnly, /'subscription_sync'/);
    assert.match(all, /'notification_sent'/);
    assert.match(all, /'subscription_store'/);
  });

  it('emits every action in the catalogue, and nothing else', () => {
    const sql = activityUnionSql({ includeSystem: true });
    for (const key of ACTION_KEYS) assert.match(sql, new RegExp(`'${key}'`), key);
    // The action column is the third select item: a quoted snake_case literal
    // or one branch of the generation CASE. Every one must be a known key.
    const emitted = [
      ...sql.matchAll(/select [^,]+, [^,]+(?:\([^)]*\))?, '([a-z_]+)'/g),
      ...sql.matchAll(/then '([a-z_]+)'|else '([a-z_]+)'/g),
    ].map((m) => m[1] ?? m[2]);
    assert.ok(emitted.length >= ACTION_KEYS.length - 4);
    for (const name of emitted) assert.ok(isActionKey(name!), `unknown action ${name}`);
  });

  it('never counts cron-made generation as her activity', () => {
    const sql = activityUnionSql({ includeSystem: true });
    assert.match(sql, /j\.artifact in \('letter', 'ondemand', 'refine', 'affirmation_guided'\)/);
  });

  it('rejects a bad placeholder index instead of emitting broken SQL', () => {
    assert.throws(() => activityUnionSql({ includeSystem: false, sinceParam: 0 }));
    assert.throws(() => activityUnionSql({ includeSystem: false, userParam: 1.5 }));
  });

  it('balances its parentheses', () => {
    const sql = activityUnionSql({ includeSystem: true, sinceParam: 1, userParam: 2 });
    let depth = 0;
    for (const ch of sql) {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      assert.ok(depth >= 0);
    }
    assert.equal(depth, 0);
  });
});

describe('action catalogue', () => {
  it('only notifications sent, subscription syncs and store-side billing are system events', () => {
    const system = ACTION_KEYS.filter((key) => ACTIONS[key].system).sort();
    assert.deepEqual(system, ['notification_sent', 'subscription_store', 'subscription_sync']);
  });

  it('knows its own keys', () => {
    assert.equal(isActionKey('gratitude_written'), true);
    assert.equal(isActionKey('toString'), false);
    assert.equal(isActionKey('drop table'), false);
  });

  it('falls back gracefully on an unknown action', () => {
    assert.equal(actionInfo('some_new_thing').label, 'some new thing');
  });
});

describe('describeAction', () => {
  it('folds the detail into the label', () => {
    assert.equal(describeAction('signed_in', 'google'), 'Signed in with Google');
    assert.equal(describeAction('signed_in', 'apple'), 'Signed in with Apple');
    assert.equal(describeAction('letter_requested', 'failed'), 'Requested their letter · failed');
    assert.equal(
      describeAction('manifest_requested', 'succeeded'),
      'Manifested a desire · delivered',
    );
    assert.equal(
      describeAction('notification_opened', 'arrival'),
      'Opened a notification · arrival',
    );
    assert.equal(describeAction('onboarding_answered', '1'), 'Answered onboarding (1 answer)');
    assert.equal(describeAction('onboarding_answered', '9'), 'Answered onboarding (9 answers)');
  });

  it('names subscription events in plain words', () => {
    assert.equal(describeAction('subscription_app', 'INITIAL_PURCHASE'), 'Started a subscription');
    assert.equal(describeAction('subscription_store', 'EXPIRATION'), 'Subscription expired');
    assert.equal(
      describeAction('subscription_store', 'SOMETHING_NEW'),
      'Subscription: something new',
    );
  });

  it('uses the bare label when there is no detail', () => {
    assert.equal(describeAction('gratitude_written', null), 'Wrote a gratitude entry');
  });
});

describe('paywall activity (2026-12-02)', () => {
  it('paywall steps read as plain sentences, with the plan', () => {
    assert.equal(describeAction('paywall', 'opened'), 'Landed on the paywall');
    assert.equal(
      describeAction('paywall', 'cancelled:aura_premium_annual'),
      'Paywall: closed the payment sheet · Annual',
    );
    assert.equal(
      describeAction('paywall', 'plan_tapped:aura_premium_monthly:monthly'),
      'Paywall: tapped a plan · Monthly',
    );
    assert.equal(
      describeAction('paywall', 'reached'),
      'Reached the paywall (after the letter, no trial yet)',
    );
    assert.equal(describeAction('paywall', 'brand_new'), 'Paywall: brand new');
  });

  it('a user who never bought is shown at the paywall, not as a profile edit', () => {
    assert.equal(describeAction('app_active', 'at_paywall'), 'Opened the app · at the paywall');
    assert.equal(describeAction('app_active', null), 'Used the app');
    const sql = activityUnionSql({ includeSystem: false });
    assert.match(sql, /public\.paywall_events/);
    assert.match(sql, /in \(12, 27, 42, 57\)/);
  });
});

describe('onboarding lists are one event, not one per row (2026-12-21)', () => {
  // The off-limits and people answers each write many rows in one go. A user
  // who picked 12 off-limits topics showed as 12 "Added a never-include word"
  // lines; it was one answer.
  const sql = activityUnionSql({ includeSystem: false, userParam: 1 });
  const source = (action: string) => sources(sql).filter((s) => s.includes(`'${action}'`));

  it('folds the onboarding off-limits answer into one counted event', () => {
    const [grouped] = source('offlimits_answered');
    assert.ok(grouped, 'missing offlimits_answered source');
    assert.match(grouped, /count\(\*\)/);
    assert.match(grouped, /group by ni\.user_id/);
    assert.match(grouped, /onboarding_completed_at/);
  });

  it('folds the onboarding people answer into one counted event', () => {
    const [grouped] = source('people_answered');
    assert.ok(grouped, 'missing people_answered source');
    assert.match(grouped, /count\(\*\)/);
    assert.match(grouped, /group by pe\.user_id/);
    assert.match(grouped, /onboarding_completed_at/);
  });

  it('keeps one event per word or person added after onboarding', () => {
    for (const [action, alias] of [
      ['never_include_added', 'ni'],
      ['person_added', 'pe'],
    ] as const) {
      const [single] = source(action);
      assert.ok(single, `missing ${action} source`);
      assert.doesNotMatch(single, /group by/);
      assert.match(single, new RegExp(`${alias}\\.created_at > p\\.onboarding_completed_at`));
    }
  });

  it('reads as plain sentences with the count', () => {
    assert.equal(
      describeAction('offlimits_answered', '12'),
      'Chose off-limits topics in onboarding (12)',
    );
    assert.equal(describeAction('people_answered', '1'), 'Named people in onboarding (1 person)');
    assert.equal(describeAction('people_answered', '3'), 'Named people in onboarding (3 people)');
  });
});

describe('backend work never counts as her activity (2026-12-25)', () => {
  const SYNCS = ['STOREKIT_DIRECT_SYNC', 'SYNC', 'SYNC_CANCELLED', 'SYNC_FREE'];

  it('a subscription sync is a system event: the scheduler writes it too', () => {
    const userOnly = activityUnionSql({ includeSystem: false });
    const app = APP_SUBSCRIPTION_EVENTS as readonly string[];
    for (const event of SYNCS) {
      assert.ok(!app.includes(event), event);
      assert.doesNotMatch(userOnly, new RegExp(`'${event}'`));
    }
    assert.equal(
      describeAction('subscription_sync', 'SYNC_FREE'),
      'Synced subscription (no active plan)',
    );
  });

  it('a purchase is still hers', () => {
    assert.match(activityUnionSql({ includeSystem: false }), /'INITIAL_PURCHASE'/);
  });

  it('a sync is listed once, never also as a store event', () => {
    const store = sources(activityUnionSql({ includeSystem: true })).find((s) =>
      s.includes(`'subscription_store'`),
    );
    assert.ok(store);
    for (const event of SYNCS) assert.match(store, new RegExp(`'${event}'`));
  });

  it('repairing a letter in the background does not move "Reached the paywall"', () => {
    assert.doesNotMatch(activityUnionSql({ includeSystem: true }), /m\.updated_at, m\.played_at/);
  });
});

describe('Razorpay subscription events (2026-12-21)', () => {
  const LABELS: Record<string, string> = {
    RAZORPAY_TRIAL: 'Started a trial (Razorpay)',
    RAZORPAY_ACTIVATED: 'Subscribed (Razorpay)',
    RAZORPAY_RENEWAL: 'Renewed (Razorpay)',
    RAZORPAY_RESUMED: 'Payments resumed (Razorpay)',
    RAZORPAY_PAYMENT_PENDING: 'Razorpay payment pending',
    RAZORPAY_HALTED: 'Razorpay payments failed',
    RAZORPAY_CANCELLED: 'Cancelled (Razorpay)',
    RAZORPAY_REFUND: 'Refunded (Razorpay)',
  };

  it('every event the backend writes has a plain-words label', () => {
    for (const [event, label] of Object.entries(LABELS)) {
      assert.equal(describeAction('subscription_store', event), label);
      assert.equal(describeAction('subscription_app', event), label);
    }
  });

  it('only checkout events count as the app’s doing, not renewals or halts', () => {
    const app = APP_SUBSCRIPTION_EVENTS as readonly string[];
    assert.ok(app.includes('RAZORPAY_TRIAL') && app.includes('RAZORPAY_ACTIVATED'));
    for (const event of ['RAZORPAY_RENEWAL', 'RAZORPAY_HALTED', 'RAZORPAY_REFUND']) {
      assert.ok(!app.includes(event));
    }
  });
});
