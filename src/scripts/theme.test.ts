import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

const KEYS = [
  'document',
  'matchMedia',
  'localStorage',
  'addEventListener',
  'setTimeout',
  'clearTimeout',
  'innerWidth',
  'innerHeight',
] as const;

const saved = new Map<string, PropertyDescriptor | undefined>();
const realNow = Date.now;
let copyId = 0;

function installGlobals(values: Record<string, unknown>) {
  saved.clear();
  for (const key of KEYS) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
}

afterEach(() => {
  Date.now = realNow;
  for (const [key, desc] of saved) {
    if (desc) {
      Object.defineProperty(globalThis, key, desc);
    } else {
      Reflect.deleteProperty(globalThis, key);
    }
  }
  saved.clear();
});

function setupHarness(
  options: {
    osDark?: boolean;
    reducedMotion?: boolean;
    stored?: string | null;
    throwStorage?: boolean;
    withViewTransition?: boolean;
    zoneLabel?: string;
  } = {},
) {
  let darkPref = options.osDark ?? false;
  let reducePref = options.reducedMotion ?? false;
  const store = new Map<string, string>();
  if (options.stored !== undefined && options.stored !== null) {
    store.set('theme', options.stored);
  }
  const storage = {
    getItem(key: string) {
      if (options.throwStorage) {
        throw new Error('blocked');
      }
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (options.throwStorage) {
        throw new Error('blocked');
      }
      store.set(key, value);
    },
  };

  const styles = new Map<string, string>();
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      setProperty: (k: string, v: string) => styles.set(k, v),
    },
  };
  const timeEl = {
    dataset: {
      zone: 'Asia/Kolkata',
      ...(options.zoneLabel ? { zoneLabel: options.zoneLabel } : {}),
    },
    textContent: '00:00',
    dateTime: '',
  };
  const buttonListeners: Record<string, ((e: { detail: number }) => void)[]> = {};
  const attrs = new Map<string, string>();
  const button = {
    querySelector: (sel: string) => (sel === 'time' ? timeEl : null),
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    getAttribute: (k: string) => attrs.get(k) ?? null,
    addEventListener: (type: string, fn: (e: { detail: number }) => void) => {
      buttonListeners[type] ??= [];
      buttonListeners[type].push(fn);
    },
    getBoundingClientRect: () => ({ left: 90, top: 30, width: 40, height: 40 }),
  };
  const status = { textContent: 'stale' };
  const lightMeta = { media: '(prefers-color-scheme: light)' };
  const darkMeta = { media: '(prefers-color-scheme: dark)' };
  const windowListeners: Record<string, ((e: { persisted?: boolean }) => void)[]> = {};
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let nextTimer = 0;

  const transitions: {
    skipCount: number;
    resolveFinished: () => void;
    rejectReady: (err: unknown) => void;
  }[] = [];

  const doc: Record<string, unknown> = {
    hidden: false,
    documentElement: root,
    getElementById: (id: string) => {
      if (id === 'theme-toggle') {
        return button;
      }
      if (id === 'theme-status') {
        return status;
      }
      return null;
    },
    querySelectorAll: (sel: string) =>
      sel === 'meta[name="theme-color"]' ? [lightMeta, darkMeta] : [],
  };
  if (options.withViewTransition) {
    doc.startViewTransition = (cb: () => void) => {
      cb();
      let resolveFinished = () => {};
      let rejectReady: (err: unknown) => void = () => {};
      const entry = {
        skipCount: 0,
        resolveFinished: () => resolveFinished(),
        rejectReady: (err: unknown) => rejectReady(err),
      };
      const finished = new Promise<void>((resolve) => {
        resolveFinished = resolve;
      });
      const ready = new Promise<void>((_, reject) => {
        rejectReady = reject;
      });
      transitions.push(entry);
      return {
        ready,
        finished,
        skipTransition() {
          entry.skipCount += 1;
        },
      };
    };
  }

  let clockNow = Date.parse('2026-11-01T10:15:20.000Z');
  Date.now = () => clockNow;

  installGlobals({
    document: doc,
    matchMedia: (q: string) => ({
      get matches() {
        return q.includes('dark') ? darkPref : reducePref;
      },
    }),
    localStorage: storage,
    addEventListener: (type: string, fn: (e: { persisted?: boolean }) => void) => {
      windowListeners[type] ??= [];
      windowListeners[type].push(fn);
    },
    setTimeout: (fn: () => void, ms: number) => {
      const id = ++nextTimer;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id: number) => timers.delete(id),
    innerWidth: 1000,
    innerHeight: 800,
  });

  return {
    root,
    timeEl,
    status,
    attrs,
    lightMeta,
    darkMeta,
    styles,
    store,
    transitions,
    setClockNow: (v: number) => {
      clockNow = v;
    },
    setHidden: (v: boolean) => {
      doc.hidden = v;
    },
    setDark: (v: boolean) => {
      darkPref = v;
    },
    setReducedMotion: (v: boolean) => {
      reducePref = v;
    },
    click: async (detail = 1) => {
      for (const fn of buttonListeners.click ?? []) {
        fn({ detail });
      }
      await new Promise((r) => queueMicrotask(() => r(undefined)));
    },
    emitWindow: (type: string, event: { persisted?: boolean } = {}) => {
      for (const fn of windowListeners[type] ?? []) {
        fn(event);
      }
    },
    timers,
  };
}

test('cycles system -> light -> dark -> system, updates metadata/live status, and ticks clock cleanly', async () => {
  const h = setupHarness({ zoneLabel: 'IST' });
  await import(`./theme.ts?${++copyId}`);

  // Initial load formats Asia/Kolkata (UTC+05:30 => 15:45), schedules next minute, does not announce.
  assert.equal(h.timeEl.textContent, '15:45');
  assert.equal(h.timeEl.dateTime, '2026-11-01T15:45+05:30');
  assert.equal(h.root.dataset.themePref, 'system');
  assert.equal(h.root.dataset.theme, undefined);
  assert.equal(h.status.textContent, 'stale');
  assert.equal(h.attrs.get('aria-label'), '15:45 IST, switch theme: now system, next light');
  assert.equal([...h.timers.values()][0]?.ms, 40_000);

  await h.click(1);
  assert.equal(h.root.dataset.themePref, 'light');
  assert.equal(h.root.dataset.theme, 'light');
  assert.deepEqual([h.lightMeta.media, h.darkMeta.media], ['all', 'not all']);
  assert.equal(h.store.get('theme'), 'light');
  assert.equal(h.status.textContent, 'theme: light');

  await h.click(1);
  assert.equal(h.root.dataset.themePref, 'dark');
  assert.equal(h.root.dataset.theme, 'dark');
  assert.deepEqual([h.lightMeta.media, h.darkMeta.media], ['not all', 'all']);
  assert.equal(h.store.get('theme'), 'dark');
  assert.equal(h.status.textContent, 'theme: dark');

  await h.click(1);
  assert.equal(h.root.dataset.themePref, 'system');
  assert.equal(h.root.dataset.theme, undefined);
  assert.deepEqual(
    [h.lightMeta.media, h.darkMeta.media],
    ['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)'],
  );
  assert.equal(h.status.textContent, 'theme: system');

  // pageshow with persisted:true reloads stored preference; visibilitychange ticks only when visible.
  h.store.set('theme', 'dark');
  h.emitWindow('pageshow', { persisted: false });
  assert.equal(h.root.dataset.themePref, 'system');
  h.emitWindow('pageshow', { persisted: true });
  assert.equal(h.root.dataset.themePref, 'dark');

  h.setClockNow(Date.parse('2026-11-01T10:16:00.000Z'));
  h.setHidden(true);
  h.emitWindow('visibilitychange');
  assert.equal(h.timeEl.textContent, '15:45');
  h.setHidden(false);
  h.emitWindow('visibilitychange');
  assert.equal(h.timeEl.textContent, '15:46');
});

test('skips View Transition on keyboard click, reduced motion, same polarity, or rapid repeat', async () => {
  const h = setupHarness({ withViewTransition: true, osDark: false, stored: 'light' });
  await import(`./theme.ts?${++copyId}`);

  // Pointer click light -> dark triggers one circular View Transition and clears active when finished.
  await h.click(1);
  assert.equal(h.transitions.length, 1);
  assert.equal(h.styles.get('--vt-x'), '11%');
  assert.equal(h.styles.get('--vt-y'), '6.25%');
  assert.ok(h.styles.get('--vt-r')?.endsWith('%'));

  // Rapid repeat click (dark -> system while active) calls skipTransition() and swaps immediately.
  await h.click(1);
  assert.equal(h.transitions.length, 1);
  assert.equal(h.transitions[0].skipCount, 1);
  assert.equal(h.root.dataset.themePref, 'system');

  // Same-polarity transitions (system/light -> light) and keyboard clicks (detail 0) never animate.
  await h.click(1); // system -> light (same polarity, osDark=false)
  assert.equal(h.transitions.length, 1);
  await h.click(0); // light -> dark via keyboard (detail 0)
  assert.equal(h.transitions.length, 1);

  // Reduced motion skips View Transitions even on dark -> light pointer click.
  h.setReducedMotion(true);
  await h.click(1); // dark -> system (dark -> light)
  assert.equal(h.transitions.length, 1);
});

test('tolerates throwing localStorage and settles active View Transitions without errors', async () => {
  const h = setupHarness({ throwStorage: true, withViewTransition: true, stored: 'light' });
  await import(`./theme.ts?${++copyId}`);
  assert.equal(h.root.dataset.themePref, 'system');
  assert.equal(h.attrs.get('aria-label'), '15:45, switch theme: now system, next light');

  await h.click(1); // system -> light
  await h.click(1); // light -> dark (starts ViewTransition #1)
  assert.equal(h.transitions.length, 1);
  h.transitions[0].rejectReady(new Error('cancelled'));
  h.transitions[0].resolveFinished();
  await Promise.resolve();

  // After vt.finished resolves, next opposite-polarity pointer click starts a fresh transition.
  h.setDark(false);
  await h.click(1); // dark -> system (light)
  assert.equal(h.transitions.length, 2);
});
