import {
  authorization,
  type Coding,
  currentUser,
  lastMonth,
  lastWeek,
  toCoding,
} from '../../src/data/coding';
import site from '../../src/data/site.json';
import { read } from '../answer';

const endpoints = (zone: string) => [lastWeek(zone), currentUser, lastMonth] as const;

// The newest day of the last seven with a minute of coding, its top language, the last heartbeat
// and the 30-day mix from WakaTime, or the reason there is none, safe to log; it never logs.
// `key` is WAKATIME_API_KEY, which holds an OAuth access token; keep the deployed secret name.
// One `ms` budget covers all three requests and their bodies; src/data/wakatime.ts allows 5 s.
// Runs at most two requests at once so /api/activity stays within Workers' 6-connection limit.
export async function fetchCoding(key: string | undefined, ms: number): Promise<Coding | string> {
  if (!key) {
    return 'no WAKATIME_API_KEY';
  }
  const urls = endpoints(site.timeZone);
  const init = { headers: authorization(key), signal: AbortSignal.timeout(ms) };
  const bodies: unknown[] = [undefined, undefined, undefined];
  let next = 0;
  let reason: string | undefined;

  const worker = async () => {
    while (next < urls.length && !reason) {
      const index = next++;
      let response: Response | undefined;
      try {
        response = await fetch(urls[index], init);
        if (reason || response.status !== 200) {
          await response.body?.cancel().catch(() => {});
          reason ??= `HTTP ${response.status}`;
          return;
        }
        bodies[index] = JSON.parse(await read(response, 1_048_576));
      } catch (error) {
        await response?.body?.cancel().catch(() => {});
        // The name only: an error's message can quote a request, and with it the key.
        reason ??= error instanceof Error ? error.name : 'unknown error';
        return;
      }
    }
  };

  await Promise.all([worker(), worker()]);
  return reason ?? toCoding(bodies[0], bodies[1], bodies[2]) ?? 'unexpected body';
}

// /api/activity's coding, or null when WakaTime gives none, within 2.5 s, under the hub's 5 s.
export async function load(key: string | undefined): Promise<Coding | null> {
  const value = await fetchCoding(key, 2_500);
  if (typeof value !== 'string') {
    return value;
  }
  console.warn(`coding: no value from WakaTime (${value})`);
  return null;
}
