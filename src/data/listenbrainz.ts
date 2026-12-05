import { fetchNowPlaying } from '../../functions/sources/now-playing';
import { getArtwork } from './artwork';
import type { NowPlaying } from './now-playing';
import snapshot from './snapshots/listenbrainz.json';

async function load(): Promise<NowPlaying> {
  const value = await fetchNowPlaying(5_000);
  if (typeof value !== 'string') {
    // getArtwork never rejects: a failed lookup, or one past its own timeout, is a null artwork.
    return { ...value, artwork: await getArtwork(value) };
  }
  console.warn(`listenbrainz: no value from ListenBrainz (${value}); using the committed snapshot`);
  // The committed value, used when ListenBrainz fails or sends a body the mapping rejects, so the
  // build needs no network. JSON gives `state` the type string, so only it is cast;
  // now-playing.test.ts proves the snapshot is an idle value toNowPlaying returns.
  return { ...snapshot, state: snapshot.state as NowPlaying['state'] };
}

// The owner's latest track when the site is built, for frontmatter only; the hub reads
// /api/now-playing. A module's top level runs once per build, so every page that imports this
// shares one request.
export const nowPlaying = await load();
