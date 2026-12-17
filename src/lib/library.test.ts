import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  clock,
  isUploadType,
  parseCollectionForm,
  parseScriptTrack,
  visibility,
  type AdminCollection,
} from './library.ts';

const base = {
  title: 'Sleep stories',
  subtitle: '',
  spine: 'olive',
  isFree: false,
  sortOrder: '10',
};

test('parseCollectionForm accepts a good collection', () => {
  const r = parseCollectionForm(base);
  assert.deepEqual(r, {
    ok: true,
    value: { title: 'Sleep stories', subtitle: '', spine: 'olive', isFree: false, sortOrder: 10 },
  });
});

test('parseCollectionForm flags each bad field', () => {
  const r = parseCollectionForm({ ...base, title: ' ', spine: 'neon', sortOrder: '-1' });
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ['sortOrder', 'spine', 'title']);
});

test('parseScriptTrack needs a title and at least a sentence', () => {
  assert.deepEqual(parseScriptTrack('Calm', 'I breathe in slowly and settle.'), { ok: true });
  const r = parseScriptTrack('', 'short');
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ['script', 'title']);
});

test('isUploadType allows audio only', () => {
  assert.equal(isUploadType('audio/mpeg'), true);
  assert.equal(isUploadType('video/mp4'), false);
});

test('clock formats milliseconds', () => {
  assert.equal(clock(65_000), '1:05');
  assert.equal(clock(null), '—');
});

test('visibility says who sees it', () => {
  const c: AdminCollection = {
    id: 'x',
    title: 't',
    subtitle: '',
    spine: 'ember',
    isFree: true,
    published: true,
    sortOrder: 1,
    archived: false,
    updatedBy: null,
    updatedAt: '',
    tracks: [
      {
        id: 'a',
        collectionId: 'x',
        title: 'a',
        source: 'tts',
        script: 's',
        voiceKey: null,
        bedKey: null,
        status: 'ready',
        error: null,
        durationMs: 1,
        sortOrder: 1,
        archived: false,
        previewUrl: null,
        updatedBy: null,
        updatedAt: '',
      },
    ],
  };
  assert.equal(visibility(c), 'Live for everyone · 1 tracks');
  assert.equal(visibility({ ...c, published: false }), 'Draft · 1 ready');
  assert.equal(visibility({ ...c, archived: true }), 'Archived · hidden');
});
