import {
  listenBrainzHeaders,
  type OnRepeat,
  toOnRepeat,
  topReleaseGroups,
} from '../../src/data/now-playing';
import { read } from '../answer';

// The owner's most played release group this week on ListenBrainz, in shelf.json's `listening`
// shape, undefined for a week with no plays, or the reason there is none, safe to log; it never
// logs. HTTP 204 means stats are not calculated yet, so it is treated as unavailable rather than
// an empty week. One `ms` budget covers the request and its body; src/data/on-repeat.ts allows 5 s.
export async function fetchOnRepeat(ms: number): Promise<OnRepeat | undefined | string> {
  try {
    const response = await fetch(topReleaseGroups, {
      signal: AbortSignal.timeout(ms),
      headers: listenBrainzHeaders,
    });
    if (!response.ok || response.status === 204) {
      await response.body?.cancel().catch(() => {});
      return `HTTP ${response.status}`;
    }
    const value = toOnRepeat(JSON.parse(await read(response, 65_536)));
    return value === null ? 'unexpected body' : value;
  } catch (error) {
    return error instanceof Error ? error.name : 'unknown error';
  }
}

// /api/activity's listening row, or null as the row for a week with no plays; null for no answer.
// 2.5 s, as /api/now-playing allows.
export async function load(): Promise<{ listening: OnRepeat | null } | null> {
  const value = await fetchOnRepeat(2_500);
  if (typeof value === 'string') {
    console.warn(`on-repeat: no value from ListenBrainz (${value})`);
    return null;
  }
  return { listening: value ?? null };
}
