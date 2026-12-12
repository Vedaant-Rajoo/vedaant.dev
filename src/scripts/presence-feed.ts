import { fromLive, type NowPlaying } from '../data/now-playing';
import { presenceState, presenceText } from '../data/presence-text';
import type { FeedSpec } from './presence-hub';

function text(value: NowPlaying, widget: HTMLElement, state: string = value.state) {
  const shown = presenceState(state, value);
  widget.dataset.state = shown;
  return presenceText(shown, value);
}

// /api/now-playing's feed for the hero presence line, without now-playing artwork logic.
export const presenceFeed: FeedSpec<NowPlaying> = [
  '/api/now-playing',
  ['presence'],
  fromLive,
  text,
];
