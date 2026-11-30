import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatAnswer, groupAnswers, screenInfo, screenRank } from './onboarding.ts';

describe('formatAnswer', () => {
  it('maps stored keys back to the wording she saw', () => {
    assert.deepEqual(formatAnswer('a05-feeling', 'updown'), { kind: 'text', text: 'Up and down' });
    assert.deepEqual(formatAnswer('q-lexicon', 'neuro'), {
      kind: 'text',
      text: 'Neuroscience & mindset',
    });
    assert.deepEqual(formatAnswer('v-consent', 'library'), {
      kind: 'text',
      text: 'No, use the pre-written library',
    });
  });

  it('keeps labels and free text as they are', () => {
    assert.deepEqual(formatAnswer('q-context', 'Ready for something new'), {
      kind: 'text',
      text: 'Ready for something new',
    });
    assert.deepEqual(formatAnswer('a04-goals', ['Confidence', 'Love & relationships']), {
      kind: 'chips',
      items: ['Confidence', 'Love & relationships'],
    });
  });

  it('splits off-limits into words and topics', () => {
    assert.deepEqual(formatAnswer('q-offlimits', { words: ['God'], topics: [] }), {
      kind: 'groups',
      groups: [{ label: 'Words', items: ['God'] }],
    });
    assert.deepEqual(formatAnswer('q-offlimits', { words: [], topics: [] }), {
      kind: 'text',
      text: 'Nothing',
    });
  });

  it('reads the ritual time object', () => {
    assert.deepEqual(formatAnswer('a08-ritual-time', { key: 'before-bed', time: '10:15pm' }), {
      kind: 'text',
      text: 'Before bed · 10:15pm',
    });
  });

  it('reads legacy people answers', () => {
    assert.deepEqual(
      formatAnswer('s09-people', [{ name: 'Maya', descriptor: 'sister' }, { name: 'Ravi' }]),
      { kind: 'chips', items: ['Maya — sister', 'Ravi'] },
    );
  });

  it('shows an unknown screen’s raw value instead of dropping it', () => {
    assert.deepEqual(formatAnswer('q-new-thing', 'whatever'), { kind: 'text', text: 'whatever' });
    assert.equal(screenInfo('q-new-thing').question, 'q-new-thing');
    assert.deepEqual(formatAnswer('s03-name', null), { kind: 'none' });
  });
});

describe('groupAnswers', () => {
  it('keeps the latest answer per screen, in flow order, with edits as history', () => {
    const rows = [
      { screen_id: 's03-name', answer: 'Raj', skipped: false, created_at: '2026-11-01T10:02:00Z' },
      {
        screen_id: 'a04-goals',
        answer: ['Calm'],
        skipped: false,
        created_at: '2026-11-01T10:00:00Z',
      },
      { screen_id: 's03-name', answer: 'Raju', skipped: false, created_at: '2026-11-01T10:05:00Z' },
      { screen_id: 'zz-unknown', answer: 'x', skipped: false, created_at: '2026-11-01T09:00:00Z' },
    ];
    const grouped = groupAnswers(rows);
    assert.deepEqual(
      grouped.map((g) => g.screenId),
      ['a04-goals', 's03-name', 'zz-unknown'],
    );
    assert.equal(grouped[1]!.latest.answer, 'Raju');
    assert.deepEqual(
      grouped[1]!.earlier.map((r) => r.answer),
      ['Raj'],
    );
  });
});

describe('q-voice (v6)', () => {
  it('labels the step and renders the stored voice key', () => {
    assert.equal(screenInfo('q-voice').step, 'Voice choice');
    assert.deepEqual(formatAnswer('q-voice', 'aria'), { kind: 'text', text: 'aria' });
    assert.deepEqual(formatAnswer('q-voice', null), { kind: 'none' });
  });

  it('sorts between gratitude and consent, and v5 rows still resolve', () => {
    assert.ok(screenRank('q-voice') > screenRank('v-gratitude'));
    assert.ok(screenRank('q-voice') < screenRank('v-consent'));
    assert.equal(screenInfo('q-belief').step, 'Q9');
  });
});
