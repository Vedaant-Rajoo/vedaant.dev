import type { Coding } from '../data/coding';
import type { NowPlaying } from '../data/now-playing';
import type { Shelf } from '../data/shelf-live';
import type { Parts } from './now-feed';

// The one <presence-hub> per page (Base.astro) keeps the live widgets current. Each feed reads one
// of the site's own endpoints, registered by the components or pages that render its widgets:
// the music widgets read /api/now-playing, and /now's four daily cells or /shelf's three rows
// read /api/activity, once per poll.
// One request at a time, later after failures, each feed on its own (FR-LV-4).
// Only widgets built from the build-time value are driven; state fixtures carry data-fixture.
// /now's value is composite: each cell takes its own part.
type Value = NowPlaying | Coding | Shelf | Parts | NonNullable<Parts[keyof Parts]>;
// Seconds before the next poll after one, two and three or more failures in a row.
const waits = [120, 240, 600];
let built = '';

function lifetime(headers: Headers) {
  const expires = Date.parse(headers.get('expires') as string);
  const date = Date.parse(headers.get('date') as string);
  const age = Math.max(Number(headers.get('age')) || 0, 0);
  return Number.isNaN(date) ? expires - Date.now() : expires - date - age * 1000;
}

export type FeedSpec<T extends Value = Value, P extends Value | null = T> = [
  path: string,
  kinds: string[],
  read: (body: unknown) => T | null,
  text?: (
    value: P,
    widget: HTMLElement,
    state?: string,
  ) => Record<string, string | null | undefined> | undefined,
  part?: (value: T, widget: HTMLElement) => P | undefined,
];

class Feed {
  widgets: HTMLElement[] = [];
  failures = 0;
  due = 0;
  busy = false;
  timer: ReturnType<typeof setTimeout> | undefined;
  last: Value | undefined;

  constructor(
    readonly path: string,
    readonly kinds: string[],
    readonly read: (body: unknown) => Value | null,
    // An added feed's texts, from its own read's value (hence never), for one of its widgets: the
    // coding cell's, a /now cell's or a shelf row's by its data-row hooks, with the date for its
    // <time>; none leaves the widget as it is.
    readonly text?: (
      value: never,
      widget: HTMLElement,
      state?: string,
    ) => Record<string, string | null | undefined> | undefined,
    // A composite value's part for one widget, as /now's four cells take theirs: undefined when the
    // answer leaves it out or it fails its check, which is that widget's failure while the others
    // update; null is a value, nothing current. Without one, every widget takes the whole value.
    readonly part?: (value: never, widget: HTMLElement) => Value | null | undefined,
  ) {}

  schedule = () => {
    clearTimeout(this.timer);
    if (this.widgets.length > 0 && !this.busy && !document.hidden) {
      // setTimeout reads its delay as a signed 32-bit number, so the negative wait before the first
      // poll, or a long one after the clock moves back, could wrap into weeks: keep it within the
      // longest wait, 0–86,400 s.
      this.timer = setTimeout(this.poll, Math.min(Math.max(this.due - Date.now(), 0), 86_400_000));
    }
  };

  poll = async () => {
    this.busy = true;
    let value: Value | null = null;
    let remaining: number | undefined;
    try {
      // One 5 s budget for the request and its body; the Functions answer within about 4 s. The
      // browser's cache answers while the last answer is fresh. Scoping by build ID isolates
      // cached answers across deploys while the Function ignores visitor query params.
      const url = built ? `${this.path}?b=${encodeURIComponent(built)}` : this.path;
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      value = response.ok ? this.read(await response.json()) : null;
      remaining = lifetime(response.headers);
    } catch {}
    this.failures = value ? 0 : this.failures + 1;
    this.last = value ?? this.last;
    for (const widget of this.widgets) {
      // Without a part, every widget takes the whole value; a failed poll gives each none. A widget
      // whose texts throw keeps the texts it shows, and the others and the next poll go on.
      try {
        const own = value && this.part ? this.part(value as never, widget) : value;
        this.update(widget, value ? own : undefined);
      } catch {}
    }
    this.busy = false;
    // After a success, wait for the server-computed remaining lifetime so client clock skew
    // neither delays nor accelerates polling; never within a minute, or a minute when missing.
    const now = Date.now();
    this.due = this.failures
      ? now + waits[Math.min(this.failures, 3) - 1] * 1000
      : now + (Math.max(remaining as number, 60_000) || 60_000);
    this.schedule();
  };

  // One widget's part of a poll: none fails it, one with a state is shown, and any other, a null
  // row too, is written with the feed's texts for the widget, unless it has none.
  update(widget: HTMLElement, own: Value | null | undefined) {
    if (own === undefined) {
      fail(widget, this.last, this.text);
    } else if (own && 'state' in own) {
      show(widget, own.state, own, this.text);
    } else {
      const texts = this.text?.(own as never, widget);
      if (texts) {
        write(widget, 'row', texts, texts.date);
      }
    }
  }
}

const feeds: Feed[] = [];
const schedule = () => {
  for (const feed of feeds) {
    feed.schedule();
  }
};

const attribute = (element: Element, name: string, value: string | null) =>
  value ? element.setAttribute(name, value) : element.removeAttribute(name);

// A feed's text formatter builds the widget's slot map and updates any DOM outside those slots.
function show(widget: HTMLElement, state: string, value: NowPlaying | Coding, text?: Feed['text']) {
  const kind = widget.dataset.widget;
  widget.dataset.state = state;
  widget.removeAttribute('aria-busy');
  const texts = text?.(value as never, widget, state);
  if (texts) {
    write(widget, kind, texts, value.at);
  }
}

// Replaces each matched leaf holder via shallow clone so updating text alongside siblings causes no CLS.
function write(
  widget: HTMLElement,
  kind: string | undefined,
  texts: object,
  at: string | null = null,
) {
  for (const [name, text] of Object.entries(texts)) {
    const holder = widget.querySelector(`[data-${kind}="${name}"]`);
    if (!holder) {
      continue;
    }
    const target =
      typeof holder.replaceWith === 'function' ? (holder.cloneNode(false) as Element) : holder;
    target.textContent = text;
    if (target instanceof HTMLTimeElement) {
      attribute(target, 'datetime', at);
    }
    if (target !== holder) {
      holder.replaceWith(target);
    }
  }
}

// A failed poll keeps every text and marks a kept value offline. Live is the exception: "now"
// would no longer be true, so it shows the same value as offline, worded as idle. A shelf row has
// no state, so it only keeps its text.
function fail(widget: HTMLElement, last: Value | undefined, text?: Feed['text']) {
  const state = widget.dataset.state;
  if (!state) {
    return;
  }
  if (state === 'live' && last && 'state' in last) {
    show(widget, 'offline', last, text);
  } else {
    widget.dataset.state = state === 'idle' || state === 'offline' ? 'offline' : 'empty';
    widget.removeAttribute('aria-busy');
  }
}

// Gives every feed its widgets on the page and polls those that have any.
function start(...more: Feed[]) {
  feeds.push(...more);
  const widgets = [...document.querySelectorAll<HTMLElement>('[data-widget]:not([data-fixture])')];
  for (const feed of feeds) {
    feed.widgets = widgets.filter(({ dataset }) => feed.kinds.includes(dataset.widget ?? ''));
  }
  addEventListener('visibilitychange', schedule);
  schedule();
}

customElements.define(
  'presence-hub',
  class extends HTMLElement {
    connectedCallback() {
      built = this.dataset.built ?? '';
      start();
    }

    disconnectedCallback() {
      built = '';
      removeEventListener('visibilitychange', schedule);
      for (const feed of feeds) {
        feed.widgets = [];
        clearTimeout(feed.timer);
      }
    }

    // A feed a page's own script adds, as /now's and /shelf's do, so no other page loads its code.
    // The hub still makes every request.
    add<T extends Value, P extends Value | null = T>(...feed: FeedSpec<T, P>) {
      start(new Feed(...(feed as ConstructorParameters<typeof Feed>)));
    }
  },
);

// The hub element as a page's script sees it.
export type Hub = HTMLElement & {
  add<T extends Value, P extends Value | null = T>(...feed: FeedSpec<T, P>): void;
};
