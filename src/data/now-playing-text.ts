import type { NowPlaying } from './now-playing';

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
