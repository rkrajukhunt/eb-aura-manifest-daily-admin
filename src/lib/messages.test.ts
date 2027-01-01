import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addProgress,
  audienceSentence,
  channelLabel,
  cleanDraft,
  draftProblem,
  MESSAGE_TEMPLATES,
  POPUP_MAX,
  PUSH_MAX,
  resultSentence,
  TITLE_MAX,
} from './messages.ts';

const both = { push: true, popup: true };
const pushOnly = { push: true, popup: false };
const popupOnly = { push: false, popup: true };
const draft = {
  title: 'Hi',
  body: 'Text',
  popupBody: '',
  target: 'home' as const,
  contact: false,
  ...both,
};

describe('admin messages', () => {
  it('has ready texts that can be sent as they are', () => {
    for (const template of MESSAGE_TEMPLATES)
      assert.equal(draftProblem({ ...draft, ...template.draft }), null);
  });

  it('refuses empty and oversized text', () => {
    assert.equal(draftProblem(draft), null);
    assert.ok(draftProblem({ ...draft, title: '  ' }));
    assert.ok(draftProblem({ ...draft, body: '' }));
    assert.ok(draftProblem({ ...draft, title: 'x'.repeat(TITLE_MAX + 1) }));
    assert.ok(draftProblem({ ...draft, body: 'x'.repeat(PUSH_MAX + 1) }));
    assert.ok(draftProblem({ ...draft, popupBody: 'x'.repeat(POPUP_MAX + 1) }));
  });

  it('needs a push or a popup, and gives a popup on its own more room', () => {
    assert.ok(draftProblem({ ...draft, push: false, popup: false }));
    const long = { ...draft, body: 'x'.repeat(POPUP_MAX) };
    assert.equal(draftProblem({ ...long, ...popupOnly }), null);
    assert.ok(draftProblem({ ...long, ...pushOnly }));
  });

  it('sends the longer popup text only with both', () => {
    const longer = { ...draft, popupBody: ' The full story ' };
    assert.equal(cleanDraft(longer).popupBody, 'The full story');
    assert.ok(!('popupBody' in cleanDraft({ ...longer, ...pushOnly })));
    assert.ok(!('popupBody' in cleanDraft({ ...longer, ...popupOnly })));
    assert.ok(!('popupBody' in cleanDraft(draft)));
  });

  it('keeps “Direct contact” only when there is a popup to show it', () => {
    assert.equal(cleanDraft({ ...draft, contact: true }).contact, true);
    assert.equal(cleanDraft({ ...draft, contact: true, ...pushOnly }).contact, undefined);
  });

  it('names the way it was sent', () => {
    assert.deepEqual([both, pushOnly, popupOnly].map(channelLabel), [
      'Push and popup',
      'Push',
      'Popup',
    ]);
  });

  it('says who gets the push and who reads it in the app', () => {
    const some = { selected: 3, reachable: 1 };
    assert.match(audienceSentence(some, both), /^1 of 3 .* A tap opens the popup/);
    assert.match(audienceSentence(some, pushOnly), /^1 of 3 .* The others get nothing/);
    assert.match(audienceSentence(some, popupOnly), /^3 people see the popup .* No push goes out/);
    assert.match(audienceSentence({ selected: 3, reachable: 0 }, pushOnly), /^Nobody here/);
    assert.match(audienceSentence({ selected: 0, reachable: 0 }, both), /no longer exist/);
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
    assert.equal(resultSentence(two), 'Sent to 130 · 19 without a push · 1 failed');
  });
});
