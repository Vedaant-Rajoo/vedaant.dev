import { read } from '../../functions/answer';
import type { NowPlaying } from './now-playing';

const searchLimit = 262_144;

type Release = { id?: unknown; title?: unknown; 'artist-credit'?: { name?: unknown }[] };
const normalize = (text: unknown) =>
  typeof text === 'string'
    ? text
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, '')
    : '';
const quote = (text: string) => `"${text.replace(/["\\]/g, '\\$&')}"`;
const credited = (release: Release, artist: string) =>
  Array.isArray(release['artist-credit']) &&
  release['artist-credit'].some((credit) => normalize(credit?.name) === artist);

// shortcut: cache resolved URLs and definite misses for the module's lifetime, one build or one
// Worker instance of the Function; transient errors are never cached so a later call retries.
const cache = new Map<string, string | null>();
let due = 0;

const defaultSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });

let clock = { now: () => Date.now(), sleep: defaultSleep };

// Test hook: overrides the clock and sleeper used for MusicBrainz 1.1 s rate-limit spacing.
export function setArtworkClock(next?: {
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  reset?: boolean;
}) {
  clock = { now: next?.now ?? (() => Date.now()), sleep: next?.sleep ?? defaultSleep };
  if (next?.reset) {
    cache.clear();
    due = 0;
  }
}

export const artworkKey = ({ artist, track, album }: NowPlaying) =>
  JSON.stringify([artist, track, album]);

// Reserves the next 1.1 s MusicBrainz slot per request without sharing Promises or I/O across
// requests in Cloudflare's workerd runtime.
async function reserve(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const now = clock.now();
  const wait = Math.max(0, due - now);
  due = Math.max(due, now) + 1100;
  if (wait > 0) {
    await clock.sleep(wait, signal);
  }
}

export async function getArtwork(value: NowPlaying): Promise<string | null> {
  if (!normalize(value.artist) || !normalize(value.track)) {
    return null;
  }
  const key = artworkKey(value);
  if (cache.has(key)) {
    return cache.get(key) ?? null;
  }
  try {
    const artwork = await lookup(value, key);
    cache.set(key, artwork);
    return artwork;
  } catch {
    return null;
  }
}

async function lookup(value: NowPlaying, key: string): Promise<string | null> {
  const signal = AbortSignal.timeout(12_000);
  const artist = normalize(value.artist);
  for (const title of new Set([value.album?.split(' - ')[0], value.track])) {
    if (!title?.trim()) {
      continue;
    }
    if (cache.has(key)) {
      return cache.get(key) ?? null;
    }
    // MusicBrainz allows one request per second per IP. Space searches by 1.1 s per slot.
    await reserve(signal);
    if (cache.has(key)) {
      return cache.get(key) ?? null;
    }
    const artwork = await search(value, artist, title, signal);
    if (artwork) {
      return artwork;
    }
  }
  return null;
}

async function search(
  value: NowPlaying,
  artist: string,
  title: string,
  signal: AbortSignal,
): Promise<string | null> {
  const query = `release:${quote(title)} AND artist:${quote(value.artist ?? '')}`;
  const response = await fetch(
    `https://musicbrainz.org/ws/2/release/?${new URLSearchParams({ query, fmt: 'json', limit: '10' })}`,
    {
      signal,
      headers: { 'User-Agent': 'vedaant.dev/1.0 (https://vedaantrajoo.com)' },
    },
  );
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`MusicBrainz HTTP ${response.status}`);
  }
  const body = JSON.parse(await read(response, searchLimit)) as { releases?: Release[] } | null;
  const rows = body?.releases;
  const releases = (Array.isArray(rows) ? rows : []).filter(
    (row) =>
      row &&
      typeof row.id === 'string' &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(row.id) &&
      normalize(row.title) === normalize(title) &&
      credited(row, artist),
  );
  return cover(releases, signal);
}

async function cover(releases: Release[], signal: AbortSignal): Promise<string | null> {
  const ids = [...new Set(releases.map((release) => release.id))].slice(0, 3);
  for (const id of ids) {
    const url = `https://coverartarchive.org/release/${id}/front-250`;
    const image = await fetch(url, { method: 'HEAD', signal });
    // shortcut: use CAA's 250px thumbnail; add resizing if measured transfer costs warrant it.
    if (image.ok && image.headers.get('content-type')?.startsWith('image/')) {
      await image.body?.cancel().catch(() => {});
      return url;
    }
    await image.body?.cancel().catch(() => {});
    if (image.status >= 500 || image.status === 429) {
      throw new Error(`CAA HTTP ${image.status}`);
    }
  }
  return null;
}
