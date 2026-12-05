import { fetchOnRepeat } from '../../functions/sources/on-repeat';
import type { OnRepeat } from './now-playing';
import { shelf } from './shelf';

// /shelf's on-repeat row: this week's most played release group from ListenBrainz when the site is
// built. On failure, it is shelf.json's `listening` row, with one `shelf:` warning; a week with no
// plays shows the row as "—". Nothing builds on a schedule, so the row is as fresh as the last
// build.
async function load(): Promise<OnRepeat | undefined> {
  const value = await fetchOnRepeat(5_000);
  if (typeof value !== 'string') {
    return value;
  }
  console.warn(`shelf: no on-repeat album from ListenBrainz (${value}); using shelf.json`);
  return shelf.listening;
}

export const onRepeat = await load();
