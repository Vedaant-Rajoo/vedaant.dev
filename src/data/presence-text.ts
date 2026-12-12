import type { NowPlaying } from './now-playing';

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
