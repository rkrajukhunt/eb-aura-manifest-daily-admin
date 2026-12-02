import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanList, coverage, describeParts, isBedKey, TONES, type AdminBed } from './music.ts';

const bed = (key: string, over: Partial<AdminBed> = {}): AdminBed => ({
  key,
  name: key,
  description: '',
  kind: 'music',
  active: true,
  dayParts: ['morning', 'afternoon', 'evening', 'night'],
  tones: ['bright', 'steady', 'tender'],
  sortOrder: 10,
  hasFile: true,
  updatedBy: null,
  updatedAt: null,
  ...over,
});

test('coverage lists the tracks on that fit day and mood', () => {
  const beds = [
    bed('piano', { dayParts: ['morning'], tones: ['bright'] }),
    bed('pad', { tones: ['tender'] }),
    bed('rain', { active: false }),
  ];
  assert.deepEqual(coverage(beds, 'morning', 'bright'), { keys: ['piano'], fallback: 'none' });
  assert.deepEqual(coverage(beds, 'night', 'tender'), { keys: ['pad'], fallback: 'none' });
});

test('coverage widens to the mood, then to any track on, never to a track off', () => {
  const beds = [
    bed('piano', { dayParts: ['morning'], tones: ['bright'] }),
    bed('rain', { active: false }),
  ];
  assert.deepEqual(coverage(beds, 'night', 'bright'), { keys: ['piano'], fallback: 'mood' });
  assert.deepEqual(coverage(beds, 'night', 'tender'), { keys: ['piano'], fallback: 'any' });
});

test('cleanList keeps known values in order and refuses an empty list', () => {
  assert.deepEqual(cleanList(['tender', 'bright', 'x'], TONES), ['bright', 'tender']);
  assert.equal(cleanList([], TONES), null);
  assert.equal(cleanList('bright', TONES), null);
});

test('labels and keys', () => {
  assert.equal(describeParts(['morning', 'afternoon', 'evening', 'night']), 'Any time of day');
  assert.equal(describeParts(['morning', 'night']), 'Morning, Night');
  assert.equal(isBedKey('warm-pad'), true);
  assert.equal(isBedKey('../x'), false);
});
