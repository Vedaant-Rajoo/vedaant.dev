// What every /api/* Function shares: its own headers, since _headers never reaches a Function's
// response; a Cache API entry per data centre; and 200 null with no-store on any failure, never a
// 5xx. This module exports no onRequest handler, so it is no route.

export interface Assets {
  fetch(input: RequestInfo | URL): Promise<Response>;
}

export interface Context<Env> {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
}

let cachedBuild = '';

// Exposed for tests; each isolate reads /_astro/build.txt at most once per deploy.
export function resetBuildCache() {
  cachedBuild = '';
}

async function deployId(assets: Assets | undefined, origin: string): Promise<string> {
  if (cachedBuild) {
    return cachedBuild;
  }
  if (!assets) {
    return '';
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, 200, undefined);
  });
  let response: Response | undefined;
  try {
    response = await Promise.race([
      assets.fetch(new Request(`${origin}/_astro/build.txt`)).catch(() => undefined),
      late,
    ]);
    if (!response?.ok) {
      await response?.body?.cancel().catch(() => {});
      return '';
    }
    const id = (await read(response, 64)).trim();
    if (!/^[0-9a-z-]{1,32}$/i.test(id)) {
      return '';
    }
    cachedBuild = id;
    return id;
  } catch {
    await response?.body?.cancel().catch(() => {});
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'",
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
};

// The cache key excludes query strings, trailing slashes and visitor headers.
// A hit restores Date and keeps Expires; Age leaves browsers only the remaining lifetime.
// Cloudflare can redate a cached hit; recover its creation time from Expires and max-age.
// Entries missing either, or expired, are misses even if the cache holds them.
// Access on previews can break cache reads; failed or >0.5 s reads miss to preserve the 5 s budget.
export async function answer<Env>(
  context: Context<Env>,
  cache: Cache,
  path: string,
  seconds: number | ((body: object) => number),
  make: (origin: string) => Promise<unknown>,
): Promise<Response> {
  const { origin } = new URL(context.request.url);
  const id = await deployId((context.env as { ASSETS?: Assets } | undefined)?.ASSETS, origin);
  const key = id ? `${origin}${path}?b=${id}` : `${origin}${path}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, 500, undefined);
  });
  const hit = await Promise.race([cache.match(key).catch(() => undefined), late]);
  clearTimeout(timer);
  const lifetime = Number(
    /(?:^|,)\s*max-age=(\d+)\s*(?=,|$)/i.exec(hit?.headers.get('cache-control') ?? '')?.[1],
  );
  const made = Date.parse(hit?.headers.get('expires') ?? '') - lifetime * 1000;
  const age = Math.floor((Date.now() - made) / 1000);
  if (hit && age < lifetime) {
    const response = new Response(hit.body, hit);
    response.headers.set('Date', new Date(made).toUTCString());
    // A clock that moved back gives no negative age.
    response.headers.set('Age', String(Math.max(age, 0)));
    response.headers.set('X-Cache', 'hit');
    return response;
  }
  const body = (await make(origin)) ?? null;
  const now = Date.now();
  const response = Response.json(body, {
    headers: { ...headers, Date: new Date(now).toUTCString(), 'X-Cache': 'miss' },
  });
  if (!body) {
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
  const kept = typeof seconds === 'number' ? seconds : seconds(body);
  response.headers.set('Cache-Control', `public, max-age=${kept}, s-maxage=${kept}`);
  response.headers.set('Expires', new Date(now + kept * 1000).toUTCString());
  // A failed put only means the next request is a miss.
  context.waitUntil(cache.put(key, response.clone()).catch(() => {}));
  return response;
}

// A response's body as text, read as it arrives and abandoned past `limit` bytes, whether or not
// it declares a Content-Length, so an upstream cannot make a Function hold an unlimited body. The
// caller's fetch signal still bounds the time. Throws a RangeError past the limit.
export async function read(response: Response, limit: number): Promise<string> {
  const tooLarge = () => new RangeError(`body over ${limit} bytes`);
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw tooLarge();
  }
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) {
      throw tooLarge();
    }
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
