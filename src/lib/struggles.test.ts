import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildMatrix,
  feelingLabel,
  feelingsInOrder,
  HARD_FEELINGS,
  parseStruggleParams,
  ranked,
  sumUsers,
  weeklyTrend,
  type AnswerCount,
} from './struggles.ts';

describe('parseStruggleParams', () => {
  it('defaults to everyone', () => {
    assert.deepEqual(parseStruggleParams({}), { range: 'all' });
  });

  it('accepts the known ranges and nothing else', () => {
    assert.deepEqual(parseStruggleParams({ range: '30d' }), { range: '30d' });
    assert.deepEqual(parseStruggleParams({ range: ['90d', '30d'] }), { range: '90d' });
    assert.deepEqual(parseStruggleParams({ range: "all'; --" }), { range: 'all' });
  });
});

const COUNTS: AnswerCount[] = [
  { question: 'obstacle', value: 'Self-doubt', users: 44 },
  { question: 'obstacle', value: 'I lose motivation', users: 49 },
  { question: 'obstacle', value: 'I forget', users: 25 },
  { question: 'obstacle', value: '  ', users: 3 },
  { question: 'feeling', value: 'struggling', users: 9 },
  { question: 'feeling', value: 'good', users: 20 },
  { question: 'feeling', value: 'new-key', users: 1 },
  { question: 'feeling', value: 'updown', users: 17 },
  { question: 'feeling', value: 'low', users: 11 },
  { question: 'feeling', value: 'okay', users: 24 },
  { question: 'goal', value: 'Confidence', users: 13 },
  { question: 'goal', value: 'Career & purpose', users: 13 },
];

describe('ranked', () => {
  it('keeps one question, most common first, and drops blanks', () => {
    assert.deepEqual(ranked(COUNTS, 'obstacle'), [
      { value: 'I lose motivation', users: 49 },
      { value: 'Self-doubt', users: 44 },
      { value: 'I forget', users: 25 },
    ]);
  });

  it('breaks ties by name', () => {
    assert.deepEqual(
      ranked(COUNTS, 'goal').map((r) => r.value),
      ['Career & purpose', 'Confidence'],
    );
  });
});

describe('feelingsInOrder', () => {
  it('uses the app order, unknown keys last', () => {
    assert.deepEqual(
      feelingsInOrder(COUNTS).map((r) => r.value),
      ['good', 'okay', 'updown', 'low', 'struggling', 'new-key'],
    );
  });

  it('counts people who feel up and down or worse', () => {
    assert.equal(sumUsers(feelingsInOrder(COUNTS), HARD_FEELINGS), 37);
  });

  it('labels keys the way the app does, raw keys otherwise', () => {
    assert.equal(feelingLabel('updown'), 'Up and down');
    assert.equal(feelingLabel('new-key'), 'new-key');
  });
});

describe('buildMatrix', () => {
  it('orders both axes by total and fills missing cells with 0', () => {
    const m = buildMatrix([
      { obstacle: 'Self-doubt', goal: 'Confidence', users: 5 },
      { obstacle: 'Self-doubt', goal: 'Money', users: 1 },
      { obstacle: 'I forget', goal: 'Money', users: 2 },
      { obstacle: 'I lose motivation', goal: 'Money', users: 9 },
      { obstacle: 'Ignored', goal: 'Money', users: 0 },
    ]);
    assert.deepEqual(m.rows, ['I lose motivation', 'Self-doubt', 'I forget']);
    assert.deepEqual(m.columns, ['Money', 'Confidence']);
    assert.deepEqual(m.cells, [
      [9, 0],
      [1, 5],
      [2, 0],
    ]);
    assert.equal(m.max, 9);
  });

  it('is empty without data', () => {
    assert.deepEqual(buildMatrix([]), { rows: [], columns: [], cells: [], max: 0 });
  });
});

describe('weeklyTrend', () => {
  it('fills the last weeks up to now, Monday-based, oldest first', () => {
    // 2026-12-01 is a Tuesday, so the current week starts Monday 2026-11-30.
    const points = weeklyTrend(
      [
        { week: '2026-11-30', answered: 4, low: 1 },
        { week: '2026-11-16', answered: 3, low: 2 },
        { week: '2026-01-05', answered: 9, low: 9 },
      ],
      new Date('2026-12-01T19:00:00Z'),
      3,
    );
    assert.deepEqual(points, [
      { week: '2026-11-16', answered: 3, low: 2, share: 67 },
      { week: '2026-11-23', answered: 0, low: 0, share: null },
      { week: '2026-11-30', answered: 4, low: 1, share: 25 },
    ]);
  });

  it('treats Sunday as the end of its week', () => {
    const [point] = weeklyTrend([], new Date('2026-12-06T23:59:00Z'), 1);
    assert.equal(point?.week, '2026-11-30');
  });
});
