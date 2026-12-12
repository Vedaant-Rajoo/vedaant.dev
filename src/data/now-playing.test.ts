import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fromLive,
  latestListen,
  playingNow,
  toNowPlaying,
  toOnRepeat,
  topReleaseGroups,
} from './now-playing';
import { shownAlbum } from './now-playing-text';
import snapshot from './snapshots/listenbrainz.json';

const now = Date.parse('2026-10-14T09:30:59Z');
const recordingId = '80f2c624-1b58-44f8-b65c-39613f9f5e09';
const releaseId = '972d8bcd-b9f5-4960-bb16-3a18d5dc65a8';
const scrobble = {
  listened_at: 1760425439,
  track_metadata: {
    track_name: 'Song',
    artist_name: 'Band',
    release_name: 'Record',
    mbid_mapping: { recording_mbid: recordingId, release_mbid: releaseId },
  },
};
const listens = (items: unknown) => ({ payload: { listens: items } });

test('live when playing-now returns a listen, at the minute it was seen', () => {
  const { listened_at: _, ...playing } = scrobble;
  const body = listens([{ ...playing, playing_now: true }]);
  assert.deepEqual(toNowPlaying(body, true, now), {
    state: 'live',
    track: 'Song',
    artist: 'Band',
    album: 'Record',
    at: '2026-10-14T09:30:00.000Z',
    url: `https://listenbrainz.org/track/${recordingId}`,
  });
});

test('idle with at coarsened to the minute', () => {
  const value = toNowPlaying(listens([scrobble]), false, now);
  assert.equal(value?.state, 'idle');
  assert.equal(value?.at, '2025-10-14T07:03:00.000Z');
  assert.equal(value?.url, `https://listenbrainz.org/track/${recordingId}`);
});

test('empty when there is no listen', () => {
  for (const live of [false, true]) {
    assert.deepEqual(toNowPlaying(listens([]), live, now), {
      state: 'empty',
      track: null,
      artist: null,
      album: null,
      at: null,
      url: null,
    });
  }
});

test('null for a malformed body', () => {
  const { listened_at: _, ...undated } = scrobble;
  for (const body of [
    null,
    'x',
    {},
    { code: 404, error: 'Cannot find user' },
    { payload: {} },
    { payload: { listens: scrobble } },
    listens([null]),
    listens([undefined]),
    listens([{ ...scrobble, track_metadata: null }]),
    listens([{ ...scrobble, track_metadata: { ...scrobble.track_metadata, track_name: 1 } }]),
    listens([undated]),
    ...['1760425439', Number.POSITIVE_INFINITY, -1, 0, 1e20, true, null].map((listened_at) =>
      listens([{ ...scrobble, listened_at }]),
    ),
  ]) {
    assert.equal(toNowPlaying(body, false, now), null, JSON.stringify(body));
  }
});

test('track drops a featured-artist credit in brackets', () => {
  const track = (track_name: string) =>
    toNowPlaying(
      listens([{ ...scrobble, track_metadata: { ...scrobble.track_metadata, track_name } }]),
      false,
      now,
    )?.track;
  for (const name of [
    'Song (feat. A)',
    'Song (Feat. A & B)',
    'Song [ft. A]',
    'Song (ft A)',
    'Song (featuring A)',
  ]) {
    assert.equal(track(name), 'Song');
  }
  assert.equal(track('Song (feat. A) - Remix'), 'Song - Remix');
  assert.equal(track('Song (Remix) [feat. A]'), 'Song (Remix)');
  for (const name of ['Song (feature film)', 'Song (Soft)', 'Song feat. A', 'Left (Ftw)']) {
    assert.equal(track(name), name);
  }
});

test('url prefers recording_mbid, falls back to release_mbid, and drops invalid MBIDs', () => {
  const url = (mbid_mapping?: Record<string, unknown>, additional_info?: Record<string, unknown>) =>
    toNowPlaying(
      listens([
        {
          ...scrobble,
          track_metadata: {
            track_name: 'Song',
            artist_name: 'Band',
            release_name: 'Record',
            mbid_mapping,
            additional_info,
          },
        },
      ]),
      false,
      now,
    )?.url;
  assert.equal(
    url({ recording_mbid: recordingId.toUpperCase() }),
    `https://listenbrainz.org/track/${recordingId}`,
  );
  assert.equal(
    url(undefined, { recording_mbid: recordingId }),
    `https://listenbrainz.org/track/${recordingId}`,
  );
  assert.equal(url({ release_mbid: releaseId }), `https://listenbrainz.org/release/${releaseId}`);
  assert.equal(
    url({ recording_mbid: 'not-a-uuid' }, { release_mbid: releaseId }),
    `https://listenbrainz.org/release/${releaseId}`,
  );
  assert.equal(url({ recording_mbid: 'not-a-uuid', release_mbid: '' }), null);
  assert.equal(url(undefined, undefined), null);
});

// The snapshot is the build's fallback: rebuilt as a ListenBrainz body, it must map back to itself.
test('the committed snapshot is an idle value the mapping would produce', () => {
  const body = listens([
    {
      listened_at: Date.parse(snapshot.at) / 1000,
      track_metadata: {
        track_name: snapshot.track,
        artist_name: snapshot.artist,
        release_name: snapshot.album ?? '',
        mbid_mapping: { release_mbid: snapshot.url.split('/').at(-1) },
      },
    },
  ]);
  assert.equal(snapshot.state, 'idle');
  const { artwork: _, ...track } = snapshot;
  assert.deepEqual(toNowPlaying(body, false, now), track);
});

test('shownAlbum drops an album named as its track', () => {
  const value = toNowPlaying(listens([scrobble]), false, now);
  assert.equal(value && shownAlbum(value), 'Record');
  const single = toNowPlaying(
    listens([
      { ...scrobble, track_metadata: { ...scrobble.track_metadata, release_name: 'Song' } },
    ]),
    false,
    now,
  );
  assert.equal(single && shownAlbum(single), null);
});

test('fromLive keeps a body in the snapshot shape, the committed snapshot included', () => {
  assert.deepEqual(fromLive(snapshot), snapshot);
  const live = toNowPlaying(listens([{ ...scrobble, playing_now: true }]), true, now);
  assert.ok(live);
  assert.deepEqual(fromLive({ ...live, artwork: null }), { ...live, artwork: null });
  const empty = { state: 'empty', track: null, artist: null, album: null, at: null, url: null };
  assert.deepEqual(fromLive({ ...empty, artwork: null }), { ...empty, artwork: null });
  // Extra fields are dropped, never passed on.
  assert.deepEqual(fromLive({ ...snapshot, extra: '<b>' }), snapshot);
  // artwork.ts accepts a release id in either case and keeps it in the URL.
  const upper = {
    ...snapshot,
    artwork: 'https://coverartarchive.org/release/391FEB5B-ED43-459B-ADFE-F7AE874175FE/front-250',
  };
  assert.deepEqual(fromLive(upper), upper);
});

test('fromLive rejects anything else, so the hub treats it as a failure', () => {
  const art = (artwork: unknown) => ({ ...snapshot, artwork });
  for (const body of [
    null,
    undefined,
    false,
    1,
    'x',
    [],
    {},
    { ...snapshot, state: 'offline' },
    { ...snapshot, state: 'loading' },
    { ...snapshot, state: 'live', track: null, artist: null, at: null },
    { ...snapshot, state: 'idle', track: '' },
    { ...snapshot, state: 'idle', album: '' },
    { ...snapshot, state: 'empty', track: 'Song' },
    { ...snapshot, track: 1 },
    { ...snapshot, album: undefined },
    { ...snapshot, at: '2026-10-13T21:49:30.000Z' },
    { ...snapshot, at: '2026-10-13T21:49:00Z' },
    { ...snapshot, at: '2026-13-13T21:49:00.000Z' },
    { ...snapshot, at: 1760425439 },
    { ...snapshot, url: `http://listenbrainz.org/track/${recordingId}` },
    { ...snapshot, url: 'https://listenbrainz.org/user/newedia' },
    { ...snapshot, url: 'https://listenbrainz.org/track/not-a-uuid' },
    { ...snapshot, url: 'https://www.last.fm/music/SHINee/_/Married+to+the+Music' },
    { ...snapshot, url: 'https://example.com/track/SHINee' },
    { ...snapshot, url: `https://user@listenbrainz.org/track/${recordingId}` },
    { ...snapshot, url: 'javascript:alert(1)' },
    art(undefined),
    art('https://example.com/release/391feb5b-ed43-459b-adfe-f7ae874175fe/front-250'),
    art('http://coverartarchive.org/release/391feb5b-ed43-459b-adfe-f7ae874175fe/front-250'),
    art('https://coverartarchive.org/release/391feb5b-ed43-459b-adfe-f7ae874175fe/front-500'),
    art('https://coverartarchive.org/release/not-a-uuid/front-250'),
    art('https://coverartarchive.org/release/391feb5b-ed43-459b-adfe-f7ae874175fe/front-250?x=1'),
    art(
      'https://example.com/?https://coverartarchive.org/release/391feb5b-ed43-459b-adfe-f7ae874175fe/front-250',
    ),
  ]) {
    assert.equal(fromLive(body), null, JSON.stringify(body));
  }
});

// /stats/user/newedia/release-groups, trimmed to what toOnRepeat reads.
const week = (release_groups: unknown) => ({ payload: { release_groups, range: 'this_week' } });
const top = { release_group_name: 'UNFORGIVEN', artist_name: 'LE SSERAFIM', listen_count: 9 };

test('toOnRepeat maps this week top release group to the shelf row', () => {
  assert.deepEqual(toOnRepeat(week([top])), {
    title: 'UNFORGIVEN',
    creator: 'LE SSERAFIM',
    plays: 9,
  });
  assert.equal(toOnRepeat(week([{ ...top, listen_count: 1 }]))?.plays, 1);
});

test('toOnRepeat: a week with no plays is undefined; anything malformed is null', () => {
  assert.equal(toOnRepeat(week([])), undefined);
  for (const body of [
    null,
    {},
    { payload: {} },
    week(top),
    week([{ ...top, release_group_name: '' }]),
    week([{ ...top, release_group_name: '  ' }]),
    week([{ ...top, artist_name: '' }]),
    week([{ ...top, listen_count: 0 }]),
    week([{ ...top, listen_count: 2.5 }]),
    week([{ ...top, listen_count: '9' }]),
    week([{ ...top, listen_count: true }]),
    week([{ ...top, listen_count: [9] }]),
    week([{ ...top, listen_count: Number.MAX_SAFE_INTEGER + 1 }]),
    week([null]),
  ]) {
    assert.equal(toOnRepeat(body), null, JSON.stringify(body));
  }
});

test('ListenBrainz endpoints target newedia without a token', () => {
  assert.equal(playingNow, 'https://api.listenbrainz.org/1/user/newedia/playing-now');
  assert.equal(latestListen, 'https://api.listenbrainz.org/1/user/newedia/listens?count=1');
  assert.equal(
    topReleaseGroups,
    'https://api.listenbrainz.org/1/stats/user/newedia/release-groups?range=this_week&count=1',
  );
});
