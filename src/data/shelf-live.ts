import { dayMonth, fullDay, initials, monthYear } from './format';
import type { OnRepeat } from './now-playing';

// /shelf's mappers, checks and text, in shelf.json's shapes, shared at build and in the browser.
// The page imports only checks and text, keeping mappers, hosts and queries out of client JS.
export interface Reading {
  title: string;
  creator: string;
  // YYYY-MM
  started?: string;
  page?: number;
}
export interface LastWatched {
  title: string;
  year: number;
  // Out of 5, in half stars.
  rating?: number;
  date: string;
}
// The rows /api/activity answers; a row left out is one whose source failed.
export interface Shelf {
  reading?: Reading | null;
  lastWatched?: LastWatched | null;
  listening?: OnRepeat | null;
}

// Mirrors shelf.ts without zod to keep client JS within budget: numeric year, rating, page and
// plays; strings for the rest. Years run from 1000 to 9999, ratings from 0.5 to 5 in half stars,
// and pages and plays are positive safe integers.
const patterns: Record<string, RegExp> = {
  title: /\S/,
  creator: /\S/,
  started: /^\d{4}-(0[1-9]|1[0-2])$/,
  date: /^\d{4}-\d\d-\d\d$/,
  year: /^[1-9]\d{3}$/,
  rating: /^(0\.5|[1-4](\.5)?|5)$/,
};
// A date must also exist: 2026-02-30 is not one, whether Date rejects it or rolls it over.
const check = (name: string, value: unknown) => {
  if (name === 'page' || name === 'plays') {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
  }
  if (!Object.hasOwn(patterns, name)) {
    return false;
  }
  return (
    typeof value === (name === 'year' || name === 'rating' ? 'number' : 'string') &&
    patterns[name].test(String(value)) &&
    (name !== 'date' ||
      new Date(value as string).getUTCDate() === Number((value as string).slice(8)))
  );
};
// Each row's field names, sorted, the optional ones in parentheses: left out when unknown, never
// null.
const rows = {
  reading: /^creator,(page,)?(started,)?title$/,
  lastWatched: /^date,(rating,)?title,year$/,
  listening: /^creator,plays,title$/,
};

function fits(value: unknown, names: RegExp) {
  const row = Object(value);
  const keys = Object.keys(row);
  return names.test(keys.sort().join()) && keys.every((name) => check(name, row[name]));
}

// Checks the three rows of a parsed /api/activity body: each null for nothing current, or a row in
// shelf.json's shape and nothing more. A row the body leaves out, or one that fails its check, is
// left out, so its widget keeps its text while the others update; null when no row is left, so the
// hub treats the answer as a failure.
export function shelfFromLive(body: unknown): Shelf | null {
  const value = Object(body);
  const kept = (Object.keys(rows) as (keyof typeof rows)[]).filter(
    (name) => value[name] !== undefined && (value[name] === null || fits(value[name], rows[name])),
  );
  return kept.length > 0 ? Object.fromEntries(kept.map((name) => [name, value[name]])) : null;
}

// "★★★★½"; repeat() drops the half.
export const stars = (value: number) => '★'.repeat(value) + (value % 1 ? '½' : '');
// "Title (2010)". The title sits between U+2068 and U+2069, as artists do in now-playing.ts, so a
// right-to-left title does not pull the year to its left.
export const withYear = (title: string, year: number) => `\u2068${title}\u2069 (${year})`;

// Each row's texts by their data-row hooks, and last watched's date for its <time>, with the whole
// day for its <abbr>, as a /writing row's date. Nothing current reads "—".
export const readingText = (row: Reading | null) => ({
  tile: row ? initials(row.title) : '',
  title: `reading · ${row?.title ?? '—'}`,
  sub: row ? row.creator + (row.started ? ` · started ${monthYear(row.started)}` : '') : '',
  meta: row?.page ? `p. ${row.page}` : '',
});
export const watchedText = (row: LastWatched | null) => ({
  tile: row ? initials(row.title) : '',
  title: `last watched · ${row ? withYear(row.title, row.year) : '—'}`,
  sub: '',
  stars: row?.rating ? stars(row.rating) : '',
  rated: row?.rating ? `rated ${row.rating} of 5` : '',
  meta: row ? dayMonth(row.date) : '',
  date: row?.date ?? null,
  full: row ? fullDay(row.date) : '',
});
export const credits = {
  reading: { label: 'via hardcover', href: 'https://hardcover.app/@newedia' },
  'last-watched': { label: 'via letterboxd', href: 'https://letterboxd.com/newedia/' },
  'on-repeat': { label: 'via listenbrainz', href: 'https://listenbrainz.org/user/newedia/' },
};

// A row a mapper built, if it fits its rules; null otherwise. Exported for functions/sources/.
export const checkField = check;
export const checkedRow = <T>(name: keyof typeof rows, row: T) =>
  fits(row, rows[name]) ? row : null;
