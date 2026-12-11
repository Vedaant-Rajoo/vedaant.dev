import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NowPlaying } from './now-playing';
import { ago, nowPlayingText, shownAlbum } from './now-playing-text';
import { presenceState, presenceText } from './presence-text';

test('ago formats elapsed minutes, hours, days, years, and clamps future stamps to 1m ago', () => {
  const realNow = Date.now;
  const fixed = Date.parse('2026-11-01T12:00:00Z');
  Date.now = () => fixed;
  try {
    assert.equal(ago(new Date(fixed + 120_000).toISOString()), '1m ago');
    assert.equal(ago(new Date(fixed - 30_000).toISOString()), '1m ago');
    assert.equal(ago(new Date(fixed - 42 * 60_000).toISOString()), '42m ago');
    assert.equal(ago(new Date(fixed - 5 * 3_600_000).toISOString()), '5h ago');
    assert.equal(ago(new Date(fixed - 14 * 86_400_000).toISOString()), '14d ago');
    assert.equal(ago(new Date(fixed - 800 * 86_400_000).toISOString()), '2y ago');
  } finally {
    Date.now = realNow;
  }
});

test('nowPlayingText and shownAlbum handle live, idle, empty, matching album, and RTL wrapping', () => {
  const realNow = Date.now;
  Date.now = () => Date.parse('2026-11-01T12:00:00Z');
  try {
    const base: NowPlaying = {
      state: 'idle',
      track: 'Song',
      artist: 'Band',
      album: 'Record',
      at: '2026-11-01T11:45:00.000Z',
      url: null,
    };
    assert.equal(shownAlbum(base), 'Record');
    assert.equal(shownAlbum({ ...base, album: 'Song' }), null);
    assert.deepEqual(nowPlayingText('idle', base), {
      track: 'Song',
      rest: '\u2068Band\u2069 · \u2068Record\u2069',
      time: '15m ago',
    });
    assert.deepEqual(nowPlayingText('live', { ...base, state: 'live', album: 'Song' }), {
      track: 'Song',
      rest: '\u2068Band\u2069',
      time: 'now',
    });
    assert.deepEqual(
      nowPlayingText('empty', {
        state: 'empty',
        track: null,
        artist: null,
        album: null,
        at: null,
        url: null,
      }),
      { track: '—', rest: '', time: '' },
    );
  } finally {
    Date.now = realNow;
  }
});

test('presenceState and presenceText format live, idle, offline, empty, and loading states', () => {
  const sample: NowPlaying = {
    state: 'live',
    track: 'Track',
    artist: 'Artist',
    album: null,
    at: '2026-11-01T11:00:00.000Z',
    url: null,
  };
  assert.equal(presenceState('live', { ...sample, track: '   ' }), 'empty');
  assert.equal(presenceState('live', { ...sample, artist: ' ' }), 'idle');
  assert.equal(presenceState('live', sample), 'live');
  assert.equal(presenceState('offline', sample), 'offline');

  assert.deepEqual(presenceText('live', sample), {
    state: 'listening — ',
    track: 'Track',
    artist: ' · \u2068Artist\u2069',
  });
  assert.deepEqual(presenceText('offline', sample), {
    state: 'not listening — last: ',
    track: 'Track',
    artist: '',
  });
  assert.deepEqual(presenceText('empty', sample), { state: '—', track: '', artist: '' });
  assert.deepEqual(presenceText('loading', sample), { state: '—', track: '', artist: '' });
});
