import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  lastDays,
  notificationUrlParams,
  notifKindLabel,
  openRate,
  parseNotificationParams,
} from './notifications.ts';

describe('parseNotificationParams (#28)', () => {
  it('defaults to every kind over 7 days', () => {
    assert.deepEqual(parseNotificationParams({}), { range: '7d', kind: 'all', page: 1 });
  });

  it('accepts a range and a kind-shaped value', () => {
    assert.deepEqual(parseNotificationParams({ range: '30d', kind: 'trial_reminder', page: '2' }), {
      range: '30d',
      kind: 'trial_reminder',
      page: 2,
    });
  });

  it('refuses anything that is not a plain kind name', () => {
    assert.equal(parseNotificationParams({ kind: "x' or 1=1 --" }).kind, 'all');
    assert.equal(parseNotificationParams({ kind: 'Trial' }).kind, 'all');
    assert.equal(parseNotificationParams({ kind: 'a'.repeat(41) }).kind, 'all');
    assert.equal(parseNotificationParams({ range: '1y' }).range, '7d');
  });

  it('leaves defaults out of the URL', () => {
    assert.deepEqual(notificationUrlParams(parseNotificationParams({})), {
      range: undefined,
      kind: undefined,
    });
  });
});

describe('labels and rates', () => {
  it('names the kinds the backend sends, and falls back for new ones', () => {
    assert.equal(notifKindLabel('trial_reminder'), 'Trial ending reminder');
    assert.equal(notifKindLabel('moment_arrival'), 'Moment arrived');
    assert.equal(notifKindLabel('brand_new_kind'), 'brand new kind');
  });

  it('has no open rate without sends', () => {
    assert.equal(openRate(0, 0), null);
    assert.equal(openRate(3, 12), 0.25);
  });

  it('lists the last N UTC days, oldest first', () => {
    assert.deepEqual(lastDays(3, new Date('2026-12-01T05:00:00Z')), [
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
    ]);
  });
});
