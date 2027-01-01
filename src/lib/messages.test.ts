import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addProgress,
  BODY_MAX,
  draftProblem,
  MESSAGE_TEMPLATES,
  resultSentence,
  TITLE_MAX,
} from './messages.ts';

describe('admin messages', () => {
  it('has ready texts that can be sent as they are', () => {
    for (const { draft } of MESSAGE_TEMPLATES) assert.equal(draftProblem(draft), null);
  });

  it('refuses empty and oversized text', () => {
    const draft = { title: 'Hi', body: 'Text', target: 'home' as const };
    assert.equal(draftProblem(draft), null);
    assert.ok(draftProblem({ ...draft, title: '  ' }));
    assert.ok(draftProblem({ ...draft, body: '' }));
    assert.ok(draftProblem({ ...draft, title: 'x'.repeat(TITLE_MAX + 1) }));
    assert.ok(draftProblem({ ...draft, body: 'x'.repeat(BODY_MAX + 1) }));
  });

  it('adds steps up and keeps the latest number waiting', () => {
    const start = { sent: 0, failed: 0, unreachable: 0, remaining: 150 };
    const one = addProgress(start, {
      claimed: 100,
      sent: 80,
      failed: 1,
      unreachable: 19,
      remaining: 50,
      paused: false,
    });
    const two = addProgress(one, {
      claimed: 50,
      sent: 50,
      failed: 0,
      unreachable: 0,
      remaining: 0,
      paused: false,
    });
    assert.deepEqual(two, { sent: 130, failed: 1, unreachable: 19, remaining: 0 });
    assert.equal(resultSentence(two), "Sent to 130 · 19 can't be reached · 1 failed");
  });
});
