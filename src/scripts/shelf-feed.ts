import { type Shelf, shelfFromLive } from '../data/shelf-live';
import { shelfText } from '../data/shelf-rows';
import type { FeedSpec } from './presence-hub';

function text(value: Shelf, widget: HTMLElement) {
  const texts = shelfText(value, widget);
  const abbr = widget.querySelector('abbr');
  if (abbr && texts && 'full' in texts) {
    if (texts.full) {
      abbr.title = texts.full;
    } else {
      abbr.removeAttribute('title');
    }
  }
  return texts;
}

// /shelf's one feed, added on /shelf alone so other pages load neither shelf-rows.ts nor its
// texts; shared checks stay in shelf-live.ts.
export const shelfFeed: FeedSpec<Shelf> = [
  '/api/activity',
  ['reading', 'last-watched', 'on-repeat'],
  shelfFromLive,
  text,
];
