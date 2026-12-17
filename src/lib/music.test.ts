import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  bedLabel,
  cleanList,
  coverage,
  describeParts,
  isBedKey,
  musicBedOptions,
  TONES,
  type AdminBed,
} from './music.ts';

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

test('musicBedOptions offers music that is on, by sort order', () => {
  const beds = [
    bed('late-piano', { name: 'Late piano', sortOrder: 30 }),
    bed('rain', { name: 'Rain', kind: 'sfx', sortOrder: 5 }),
    bed('off-pad', { name: 'Off pad', active: false, sortOrder: 1 }),
    bed('warm-pad', { name: 'Warm pad', sortOrder: 10 }),
  ];
  assert.deepEqual(musicBedOptions(beds), [
    { key: 'warm-pad', name: 'Warm pad' },
    { key: 'late-piano', name: 'Late piano' },
  ]);
  assert.deepEqual(musicBedOptions([]), []);
});

test('bedLabel names the music under a script track', () => {
  const names = { 'warm-pad': 'Warm pad' };
  assert.equal(bedLabel('warm-pad', names), 'Warm pad');
  assert.equal(bedLabel(null, names), 'Default music');
  assert.equal(bedLabel(undefined, names), 'Default music');
  assert.equal(bedLabel('gone-bed', names), 'gone-bed');
  assert.equal(bedLabel('toString', names), 'toString');
});
