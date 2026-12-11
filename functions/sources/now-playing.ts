import {
  latestListen,
  listenBrainzHeaders,
  type NowPlaying,
  playingNow,
  toNowPlaying,
} from '../../src/data/now-playing';
import { read } from '../answer';

async function readListen(
  url: string,
  live: boolean,
  signal: AbortSignal,
): Promise<NowPlaying | string> {
  const response = await fetch(url, { signal, headers: listenBrainzHeaders });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    return `HTTP ${response.status}`;
  }
  return toNowPlaying(JSON.parse(await read(response, 65_536)), live) ?? 'unexpected body';
}

// The owner's latest ListenBrainz track in the committed snapshot's shape, without artwork, or the
// reason there is none, safe to log; it never logs. Reads /playing-now first, then /listens only
// when nothing is playing. One `ms` budget covers both requests and their bodies;
// src/data/listenbrainz.ts allows 5 s.
export async function fetchNowPlaying(ms: number): Promise<NowPlaying | string> {
  const signal = AbortSignal.timeout(ms);
  try {
    const live = await readListen(playingNow, true, signal);
    if (typeof live === 'string' || live.state !== 'empty') {
      return live;
    }
    return await readListen(latestListen, false, signal);
  } catch (error) {
    return error instanceof Error ? error.name : 'unknown error';
  }
}

// /api/now-playing's value, or null when ListenBrainz gives none, within 2.5 s: with the 1.5 s
// artwork wait, under the hub's 5 s.
export async function load(): Promise<NowPlaying | null> {
  const value = await fetchNowPlaying(2_500);
  if (typeof value !== 'string') {
    return value;
  }
  console.warn(`now-playing: no value from ListenBrainz (${value})`);
  return null;
}
