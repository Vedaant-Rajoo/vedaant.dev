import { fromLive, type NowPlaying } from '../data/now-playing';
import { nowPlayingText } from '../data/now-playing-text';
import type { Hub } from './presence-hub';

// Preloads artwork off-DOM while keeping the fallback glyph visible until the new cover loads.
function showArtwork(widget: HTMLElement, { artwork = null }: NowPlaying) {
  const image = widget.querySelector<HTMLImageElement>('[data-now-playing="artwork"]');
  if (!image || image.getAttribute('src') === artwork) {
    return;
  }
  image.hidden = true;
  if (!artwork) {
    delete image.dataset.pending;
    image.removeAttribute('src');
    return;
  }
  image.dataset.pending = artwork;
  const next = new Image();
  next.onload = () => {
    if (image.dataset.pending === artwork) {
      image.setAttribute('src', artwork);
      image.hidden = false;
    }
  };
  next.onerror = () => {
    if (image.dataset.pending === artwork) {
      delete image.dataset.pending;
      image.removeAttribute('src');
    }
  };
  next.src = artwork;
}

const attribute = (element: Element, name: string, value: string | null) =>
  value ? element.setAttribute(name, value) : element.removeAttribute(name);

function text(value: NowPlaying, widget: HTMLElement, state: string = value.state) {
  showArtwork(widget, value);
  attribute(widget, 'href', value.url);
  return nowPlayingText(state, value);
}

// /api/now-playing's feed for /now's artwork card.
export const nowPlayingFeed: Parameters<Hub['add']> = [
  '/api/now-playing',
  ['now-playing'],
  fromLive,
  text,
];

export function initArtwork(doc: Document = document) {
  for (const image of doc.querySelectorAll<HTMLImageElement>('[data-now-playing="artwork"]')) {
    image.addEventListener('error', () => {
      image.hidden = true;
    });
    if (image.complete && image.hasAttribute('src') && image.naturalWidth === 0) {
      image.hidden = true;
    }
  }
}
