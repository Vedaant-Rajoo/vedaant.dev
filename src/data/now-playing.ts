export interface NowPlaying {
  state: 'live' | 'idle' | 'empty';
  track: string | null;
  artist: string | null;
  album: string | null;
  at: string | null;
  url: string | null;
  artwork?: string | null;
}

// ListenBrainz's read endpoints are public and need no token; only a User-Agent identifies the
// site. The hub reads /api/now-playing and /api/activity and never contacts ListenBrainz.
const user = 'newedia';
export const listenBrainzHeaders = { 'User-Agent': 'vedaant.dev/1.0 (https://vedaantrajoo.com)' };
export const playingNow = `https://api.listenbrainz.org/1/user/${user}/playing-now`;
export const latestListen = `https://api.listenbrainz.org/1/user/${user}/listens?count=1`;
// This week's most played release group, for /shelf's on-repeat row.
export const topReleaseGroups = `https://api.listenbrainz.org/1/stats/user/${user}/release-groups?range=this_week&count=1`;

interface Listen {
  listened_at?: unknown;
  track_metadata?: {
    track_name?: unknown;
    artist_name?: unknown;
    release_name?: unknown;
    additional_info?: { recording_mbid?: unknown; release_mbid?: unknown } | null;
    mbid_mapping?: { recording_mbid?: unknown; release_mbid?: unknown } | null;
  } | null;
}

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const mbid = (value: unknown) =>
  typeof value === 'string' && uuid.test(value) ? value.toLowerCase() : null;

// The song alone: scrobbled titles often keep a featured artist, "Song (feat. X)" or "Song [ft. X]".
// shortcut: one bracket level; "(feat. A (B))" leaves a stray ")". Add a rule here per new pattern.
const song = (value: unknown) =>
  text(
    typeof value === 'string'
      ? value.replace(/\s*[([](?:feat(?:uring)?|ft)\b\.?[^)\]]*[)\]]/gi, '')
      : value,
  );

const trackUrl =
  /^https:\/\/listenbrainz\.org\/(?:track|release)\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

const link = (meta: NonNullable<Listen['track_metadata']>) => {
  const recording =
    mbid(meta.mbid_mapping?.recording_mbid) ?? mbid(meta.additional_info?.recording_mbid);
  if (recording) {
    return `https://listenbrainz.org/track/${recording}`;
  }
  const release = mbid(meta.mbid_mapping?.release_mbid) ?? mbid(meta.additional_info?.release_mbid);
  return release ? `https://listenbrainz.org/release/${release}` : null;
};

// Maps a parsed /playing-now (`live = true`) or /listens JSON body; null when the body is not one.
// A live track's `at` is when it was seen playing, so a build-time value can still say how long
// ago that was.
export function toNowPlaying(body: unknown, live = false, now = Date.now()): NowPlaying | null {
  const listens = (body as { payload?: { listens?: unknown } } | null)?.payload?.listens;
  if (!Array.isArray(listens)) {
    return null;
  }
  if (listens.length === 0) {
    return { state: 'empty', track: null, artist: null, album: null, at: null, url: null };
  }
  const first = listens[0] as Listen | null | undefined;
  const meta = first && typeof first === 'object' ? first.track_metadata : null;
  const track = song(meta?.track_name);
  const artist = text(meta?.artist_name);
  if (!first || !meta || track === null || artist === null) {
    return null;
  }
  const seconds = typeof first.listened_at === 'number' ? first.listened_at : Number.NaN;
  // Coarsened to the minute, for privacy; an invalid date when the time is unusable.
  const at = new Date(Math.floor((live ? now : seconds * 1000) / 60_000) * 60_000);
  if (!(live || (Number.isFinite(seconds) && seconds > 0)) || Number.isNaN(at.getTime())) {
    return null;
  }
  return {
    state: live ? 'live' : 'idle',
    track,
    artist,
    album: text(meta.release_name),
    at: at.toISOString(),
    url: link(meta),
  };
}

const states = new Set<unknown>(['live', 'idle', 'empty']);
const cover =
  /^https:\/\/coverartarchive\.org\/release\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/front-250$/i;
export const isArtwork = (value: unknown): value is string =>
  typeof value === 'string' && cover.test(value);
const nonEmpty = (value: unknown) => typeof value === 'string' && value !== '';
// A whole minute, written as toNowPlaying writes it. coding.ts repeats this: change both together.
export const minute = (value: unknown) => {
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return time % 60_000 === 0 && new Date(time).toISOString() === value;
};

// Checks a parsed /api/now-playing body: the committed snapshot's seven fields and nothing else,
// each in the form the Function writes; null for anything else, so the hub treats it as a failure.
// The link must match ListenBrainz's track/release UUID path and the artwork must be a Cover Art
// Archive thumbnail, because they end up in an href and an <img src>.
export function fromLive(body: unknown): NowPlaying | null {
  const { state, track, artist, album, at, url, artwork } = (body ?? {}) as Record<string, unknown>;
  if (!states.has(state)) {
    return null;
  }
  const valid =
    state === 'empty'
      ? track === null &&
        artist === null &&
        album === null &&
        at === null &&
        url === null &&
        artwork === null
      : nonEmpty(track) &&
        nonEmpty(artist) &&
        (album === null || nonEmpty(album)) &&
        minute(at) &&
        (url === null || (typeof url === 'string' && trackUrl.test(url))) &&
        (artwork === null || isArtwork(artwork));
  return valid ? ({ state, track, artist, album, at, url, artwork } as NowPlaying) : null;
}

// The album the /now cell shows beside the artist: none when it is named as the track, as a
// single's is, so the name is not read twice.
export const shownAlbum = ({ track, album }: NowPlaying) => (album === track ? null : album);

// The age the /now cell shows. Under a minute, or ahead of the clock, reads "1m ago".
export function ago(time: string) {
  const minutes = Math.max(1, Math.floor((Date.now() - Date.parse(time)) / 60_000));
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return days < 365 ? `${days}d ago` : `${Math.floor(days / 365)}y ago`;
}

// The text of the /now cell, at build and in the hub: the track, then the artist and album on a
// line of their own. Artist and album each sit between U+2068 and U+2069, so a right-to-left name
// reorders neither the other nor the separator.
export function nowPlayingText(state: string, value: NowPlaying) {
  const { track, artist, at } = value;
  const album = shownAlbum(value);
  const after = album ? ` · \u2068${album}\u2069` : '';
  const rest = artist ? `\u2068${artist}\u2069${after}` : '';
  const time = state === 'live' ? 'now' : (at && ago(at)) || '';
  return { track: track ?? '—', rest, time };
}

// The hero's presence line: no track reads empty, and live without an artist reads idle.
export function presenceState(state: string, { track, artist }: NowPlaying) {
  if (!track?.trim()) {
    return 'empty';
  }
  return state === 'live' && !artist?.trim() ? 'idle' : state;
}

export function presenceText(state: string, { track, artist }: NowPlaying) {
  const shown = state !== 'empty' && state !== 'loading';
  const live = state === 'live';
  const idle = shown ? 'not listening — last: ' : '—';
  return {
    state: live ? 'listening — ' : idle,
    track: shown ? (track ?? '') : '',
    artist: live ? ` · \u2068${artist}\u2069` : '',
  };
}

// /shelf's on-repeat row, in shelf.json's `listening` shape.
export interface OnRepeat {
  title: string;
  creator: string;
  plays: number;
}

// Maps a parsed /stats/user/.../release-groups body: this week's top release group; undefined for a
// week with no plays, which shows the row as "—"; null when the body is not one.
export function toOnRepeat(body: unknown): OnRepeat | undefined | null {
  const groups = (body as { payload?: { release_groups?: unknown } } | null)?.payload
    ?.release_groups;
  if (!Array.isArray(groups)) {
    return null;
  }
  if (groups.length === 0) {
    return undefined;
  }
  const first = groups[0] as {
    release_group_name?: unknown;
    artist_name?: unknown;
    listen_count?: unknown;
  } | null;
  const title = text(first?.release_group_name)?.trim();
  const creator = text(first?.artist_name)?.trim();
  const plays = first?.listen_count;
  return title && creator && typeof plays === 'number' && Number.isSafeInteger(plays) && plays >= 1
    ? { title, creator, plays }
    : null;
}
