import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { listenBrainzHeaders, topReleaseGroups } from '../../src/data/now-playing';
import { fetchOnRepeat, load } from './on-repeat';

const original = { fetch: globalThis.fetch, warn: console.warn, timeout: AbortSignal.timeout };
let requests: { url: string; init?: RequestInit }[];
let warnings: string[];

const week = (release_groups: unknown) => Response.json({ payload: { release_groups } });
const top = { release_group_name: 'UNFORGIVEN', artist_name: 'LE SSERAFIM', listen_count: 9 };

function listenBrainzAnswers(answer: () => Response | Promise<Response>) {
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), init });
    return answer();
  };
}

beforeEach(() => {
  requests = [];
  warnings = [];
  console.warn = (message: string) => warnings.push(message);
});

afterEach(() => {
  globalThis.fetch = original.fetch;
  console.warn = original.warn;
  AbortSignal.timeout = original.timeout;
});

test("loads this week's top release group as the listening row", async () => {
  listenBrainzAnswers(() => week([top]));
  assert.deepEqual(await load(), {
    listening: { title: 'UNFORGIVEN', creator: 'LE SSERAFIM', plays: 9 },
  });
});

test('asks ListenBrainz for the top release group with User-Agent alone, within 2.5 s', async () => {
  const budgets: number[] = [];
  AbortSignal.timeout = (ms: number) => {
    budgets.push(ms);
    return original.timeout.call(AbortSignal, ms);
  };
  listenBrainzAnswers(() => week([top]));
  await load();
  assert.deepEqual(budgets, [2_500]);
  assert.deepEqual(
    requests.map(({ url, init }) => [url, init?.headers, Object.keys(init ?? {}).sort()]),
    [[topReleaseGroups, listenBrainzHeaders, ['headers', 'signal']]],
  );
});

test('a week with no plays is a value: a null row', async () => {
  listenBrainzAnswers(() => week([]));
  assert.deepEqual(await load(), { listening: null });
  assert.deepEqual(warnings, []);
});

// src/data/on-repeat.ts reads ListenBrainz through fetchOnRepeat, then logs its own line and falls
// back to shelf.json's row, so the reader returns the reason and logs nothing.
test('fetchOnRepeat uses a 5,000 ms budget and returns safe reasons without logging', async () => {
  const budgets: number[] = [];
  AbortSignal.timeout = (ms: number) => {
    budgets.push(ms);
    return original.timeout.call(AbortSignal, ms);
  };
  listenBrainzAnswers(() => week([top]));
  assert.deepEqual(await fetchOnRepeat(5_000), {
    title: 'UNFORGIVEN',
    creator: 'LE SSERAFIM',
    plays: 9,
  });
  assert.deepEqual(budgets, [5_000]);
  // A week with no plays is a value, not a reason: the build shows "—", not shelf.json's row.
  listenBrainzAnswers(() => week([]));
  assert.equal(await fetchOnRepeat(5_000), undefined);
  // HTTP 204 means stats are not calculated yet, not an empty week.
  listenBrainzAnswers(() => new Response(null, { status: 204 }));
  assert.equal(await fetchOnRepeat(5_000), 'HTTP 204');
  // The load tests below pin each reason; these check the limit edge, silence and a safe name.
  listenBrainzAnswers(() => new Response(`"${'x'.repeat(65_536)}"`));
  assert.equal(await fetchOnRepeat(5_000), 'RangeError');
  listenBrainzAnswers(() => {
    throw new TypeError(`fetch failed for ${topReleaseGroups}`);
  });
  assert.equal(await fetchOnRepeat(5_000), 'TypeError');
  assert.deepEqual(warnings, []);
});

test('an upstream error, a bad or oversized body, or a thrown fetch is no value', async () => {
  const cases: [() => Response, string][] = [
    [() => new Response(null, { status: 204 }), 'HTTP 204'],
    [() => new Response('no', { status: 500 }), 'HTTP 500'],
    [() => Response.json({ code: 429, error: 'Rate limit exceeded' }), 'unexpected body'],
    [() => week([{ ...top, listen_count: 0 }]), 'unexpected body'],
    [() => new Response('{'), 'SyntaxError'],
    [() => new Response(`"${'x'.repeat(70_000)}"`), 'RangeError'],
    [
      () => {
        throw new TypeError(`fetch failed for ${topReleaseGroups}`);
      },
      'TypeError',
    ],
  ];
  for (const [index, [answer, reason]] of cases.entries()) {
    listenBrainzAnswers(answer);
    assert.equal(await load(), null);
    assert.equal(warnings.length, index + 1);
    assert.equal(warnings.at(-1), `on-repeat: no value from ListenBrainz (${reason})`);
  }
});
