import { month, monthYear } from './format';
import { type LastWatched, type Reading, readingText, watchedText, withYear } from './shelf-live';

// /now's cells for the reading and last-watched rows: kept separate from shelf-live.ts and
// shelf-rows.ts so /shelf loads neither these cells nor format.ts's month().
export function readingCell(row: Reading | null) {
  const { tile, meta: page } = readingText(row);
  return {
    label: 'reading',
    tile,
    name: row?.title ?? '—',
    sub: [row?.creator, page].filter(Boolean).join(' · '),
    date: row?.started ?? null,
    lead: row?.started ? 'started ' : '',
    meta: row?.started ? monthYear(row.started) : '',
    full: row?.started ? `started ${month(row.started)}` : '',
  };
}

export function watchedCell(row: LastWatched | null) {
  // The row's "last watched · …" title is the cell's label and name instead.
  const { title, ...texts } = watchedText(row);
  return { ...texts, label: 'last watched', name: row ? withYear(row.title, row.year) : '—' };
}
