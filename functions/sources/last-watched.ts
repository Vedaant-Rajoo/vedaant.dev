import { checkedRow, checkField, type LastWatched } from '../../src/data/shelf-live';
import { read } from '../answer';

// The owner's Letterboxd diary, for /api/activity's lastWatched row: public, no key.
export const letterboxd = 'https://letterboxd.com/newedia/rss/';

const leaves = new Set([
  'letterboxd:filmTitle',
  'letterboxd:filmYear',
  'letterboxd:watchedDate',
  'letterboxd:memberRating',
]);
const named: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const open = /<([A-Za-z_][\w.:-]*)(?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*(\/?)>/y;
const close = /<\/([A-Za-z_][\w.:-]*)\s*>/y;

const xmlChar = (point: number) =>
  point === 0x9 ||
  point === 0xa ||
  point === 0xd ||
  (point >= 0x20 && point <= 0xd7ff) ||
  (point >= 0xe000 && point <= 0xfffd) ||
  (point >= 0x10000 && point <= 0x10ffff);

// Ordinary XML text with its five entities and character references decoded, once; null when it has
// an entity XML does not define, a disallowed XML 1.0 Char, or a bare &.
function decode(raw: string) {
  let bad = false;
  const decoded = raw.replace(/&([^;&]*);?/g, (match, name: string) => {
    const code = /^#(?:x([0-9a-f]+)|(\d+))$/i.exec(name);
    const point = code ? Number.parseInt(code[1] ?? code[2], code[1] ? 16 : 10) : Number.NaN;
    const ok = match.endsWith(';') && (Object.hasOwn(named, name) || xmlChar(point));
    bad ||= !ok;
    return ok ? (named[name] ?? String.fromCodePoint(point)) : '';
  });
  return bad ? null : decoded;
}

// Where the scan is: the open elements, whether the root and a channel were seen, the item being
// read and the leaf in it, and the entry chosen so far.
interface Feed {
  path: string[];
  channel: boolean;
  ended: boolean;
  item?: Record<string, string>;
  leaf?: string;
  best?: Record<string, string>;
}
interface Token {
  end: number;
  name?: string;
  closing?: boolean;
  empty?: boolean;
  text?: string;
}
const sections = [
  ['<!--', '-->'],
  ['<?', '?>'],
  ['<![CDATA[', ']]>'],
];

// The markup at `at`, a "<": a tag, or a comment, processing instruction or CDATA section, which
// hold no elements; a CDATA section's text is literal. Null for anything else, such as a DOCTYPE,
// which could declare entities, or a section without its end.
function markup(xml: string, at: number): Token | null {
  for (const [start, stop] of sections) {
    if (xml.startsWith(start, at)) {
      const done = xml.indexOf(stop, at + start.length);
      const text = start === '<![CDATA[' ? xml.slice(at + start.length, done) : '';
      return done === -1 ? null : { end: done + stop.length, text };
    }
  }
  for (const [pattern, closing] of [
    [close, true],
    [open, false],
  ] as const) {
    pattern.lastIndex = at;
    const match = pattern.exec(xml);
    if (match) {
      return { end: pattern.lastIndex, name: match[1], closing, empty: match[2] === '/' };
    }
  }
  return null;
}

// Adds text to the leaf being read, if any; false for text XML does not allow.
function append(feed: Feed, text: string | null) {
  if (text === null || (feed.path.length === 0 && text.trim() !== '')) {
    return false;
  }
  if (feed.item && feed.leaf) {
    feed.item[feed.leaf] += text;
  }
  return true;
}

// Opens an element; false for a second root, a root that is not <rss>, or markup in a leaf.
function enter(feed: Feed, name: string) {
  // shortcut: at most 32 XML levels, raise if a real Letterboxd feed needs deeper markup
  if (
    feed.ended ||
    feed.leaf ||
    feed.path.length >= 32 ||
    (feed.path.length === 0 && name !== 'rss')
  ) {
    return false;
  }
  const depth = feed.path.push(name);
  feed.channel ||= depth === 2 && name === 'channel';
  if (depth === 3 && feed.path[1] === 'channel' && name === 'item') {
    feed.item = {};
  } else if (feed.item && depth === 4 && leaves.has(name)) {
    feed.leaf = name;
    feed.item[name] = '';
  }
  return true;
}

// Closes an element; false when it is not the one open. A closed item with a film title and a
// valid watched date becomes the choice when its date is later than the choice's.
function leave(feed: Feed, name: string) {
  if (feed.path.pop() !== name) {
    return false;
  }
  if (feed.leaf === name) {
    feed.leaf = undefined;
  }
  const item = feed.item;
  if (item && name === 'item' && feed.path.length === 2) {
    const watched = item['letterboxd:watchedDate']?.trim() ?? '';
    const best = feed.best?.['letterboxd:watchedDate'].trim() ?? '';
    if (item['letterboxd:filmTitle']?.trim() && checkField('date', watched) && watched > best) {
      item['letterboxd:watchedDate'] = watched;
      feed.best = item;
    }
    feed.item = undefined;
  }
  feed.ended = feed.path.length === 0;
  return true;
}

// Reads one token; false when it breaks the document.
function step(feed: Feed, { name, closing, empty, text = '' }: Token) {
  if (!append(feed, text)) {
    return false;
  }
  if (name === undefined) {
    return true;
  }
  return (closing || enter(feed, name)) && (!(closing || empty) || leave(feed, name));
}

// Maps the diary feed's text: the entry with the latest watched date, the earlier one in the feed
// on a tie, never the latest posted; undefined when the feed has no diary entry; null when the text
// is not a whole RSS document or the chosen entry has no usable title or year. Items without a film
// title or a watched date, as lists are, are skipped. A rating from 0.5 to 5 in half stars is kept;
// none, 0 or anything else leaves it out.
// shortcut: four letterboxd:* text leaves or one CDATA section, use an XML parser for nested markup
export function toLastWatched(xml: string): LastWatched | undefined | null {
  const feed: Feed = { path: [], channel: false, ended: false };
  // Each turn reads the text up to the next "<", then the markup there, so `at` always moves on.
  let at = 0;
  while (at < xml.length) {
    const next = xml.indexOf('<', at);
    const end = next === -1 ? xml.length : next;
    const token = next === -1 ? { end } : markup(xml, next);
    const raw = xml.slice(at, end);
    if (!append(feed, feed.leaf ? decode(raw) : raw) || !token || !step(feed, token)) {
      return null;
    }
    at = token.end;
  }
  return feed.ended && feed.channel ? chosen(feed.best) : null;
}

function chosen(best: Record<string, string> | undefined) {
  if (!best) {
    return undefined;
  }
  const year = best['letterboxd:filmYear']?.trim() ?? '';
  const value = Number(best['letterboxd:memberRating']?.trim() || Number.NaN);
  return checkedRow('lastWatched', {
    title: best['letterboxd:filmTitle'].trim(),
    year: /^\d{4}$/.test(year) ? Number(year) : Number.NaN,
    ...(checkField('rating', value) && { rating: value }),
    date: best['letterboxd:watchedDate'].trim(),
  });
}

// /api/activity's lastWatched row: the latest film in the owner's public Letterboxd diary, in
// shelf.json's `lastWatched` shape, or null as the row when the diary has none; null for no answer.
// The feed needs no key.
export async function load(): Promise<{ lastWatched: LastWatched | null } | null> {
  try {
    // 3 s for the request and its body, under the hub's 5 s; the feed is about 50 entries.
    const response = await fetch(letterboxd, { signal: AbortSignal.timeout(3_000) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return fail(`HTTP ${response.status}`);
    }
    const value = toLastWatched(await read(response, 1_048_576));
    return value === null ? fail('unexpected body') : { lastWatched: value ?? null };
  } catch (error) {
    return fail(error instanceof Error ? error.name : 'unknown error');
  }
}

function fail(reason: string) {
  console.warn(`last-watched: no value from Letterboxd (${reason})`);
  return null;
}
