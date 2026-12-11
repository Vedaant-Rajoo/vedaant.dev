import type { OnRepeat } from './now-playing';
import { readingText, type Shelf, watchedText } from './shelf-live';

// /shelf's live row text formatting: kept separate from shelf-live.ts and shelf-cells.ts so /now
// does not load row-only formatting.
export const listeningText = (row: OnRepeat | null) => ({
  tile: '♪',
  title: `on repeat · ${row?.title ?? '—'}`,
  sub: row ? `${row.creator} · this week` : '',
  meta: row ? `${row.plays} ${row.plays === 1 ? 'play' : 'plays'}` : '',
});

// The texts of the row a widget shows, by its data-widget; none when the answer leaves it out.
// Annotated, so the union keeps last watched's own fields.
export function shelfText(
  { reading, lastWatched, listening }: Shelf,
  { dataset: { widget: kind } }: { dataset: DOMStringMap },
):
  | ReturnType<typeof readingText>
  | ReturnType<typeof watchedText>
  | ReturnType<typeof listeningText>
  | undefined {
  if (kind === 'reading') {
    return reading === undefined ? undefined : readingText(reading);
  }
  if (kind === 'last-watched') {
    return lastWatched === undefined ? undefined : watchedText(lastWatched);
  }
  return listening === undefined ? undefined : listeningText(listening);
}
