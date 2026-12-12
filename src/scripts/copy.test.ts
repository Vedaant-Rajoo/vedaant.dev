import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

const KEYS = ['document', 'navigator', 'location', 'setTimeout', 'clearTimeout'] as const;
const saved = new Map<string, PropertyDescriptor | undefined>();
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
  for (const [key, desc] of saved) {
    if (desc) {
      Object.defineProperty(globalThis, key, desc);
    } else {
      Reflect.deleteProperty(globalThis, key);
    }
  }
  saved.clear();
});

function setupCopy(hasClipboard = true) {
  const status = { textContent: '' };
  const textSpan = {
    childNodes: ['email →'],
    textContent: 'email →',
    style: { width: '' },
    getBoundingClientRect: () => ({ width: 64 }),
    replaceChildren(...nodes: unknown[]) {
      this.textContent = nodes.join('');
    },
  };
  const listeners: Record<string, ((event: Record<string, unknown>) => void)[]> = {};
  const link = {
    pathname: 'hi%40example.com',
    href: 'mailto:hi@example.com',
    firstElementChild: textSpan,
    addEventListener: (type: string, fn: (event: Record<string, unknown>) => void) => {
      listeners[type] ??= [];
      listeners[type].push(fn);
    },
  };
  const timers = new Map<number, () => void>();
  let nextTimer = 0;
  const writes: { text: string; resolve: () => void; reject: (e: unknown) => void }[] = [];
  const locationObj = { href: 'https://vedaantrajoo.com/' };

  installGlobals({
    document: {
      getElementById: (id: string) => (id === 'copy-status' ? status : null),
      querySelectorAll: (sel: string) => (sel === 'a[data-copy]' ? [link] : []),
    },
    navigator: hasClipboard
      ? {
          clipboard: {
            writeText: (text: string) =>
              new Promise<void>((resolve, reject) => {
                writes.push({ text, resolve, reject });
              }),
          },
        }
      : {},
    location: locationObj,
    setTimeout: (fn: () => void) => {
      const id = ++nextTimer;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id: number) => timers.delete(id),
  });

  const fireClick = (mods: Record<string, boolean> = {}) => {
    let prevented = false;
    const event = {
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      ...mods,
      preventDefault() {
        prevented = true;
      },
    };
    for (const fn of listeners.click ?? []) {
      fn(event);
    }
    return prevented;
  };

  return { status, textSpan, link, writes, timers, locationObj, fireClick };
}

test('copies decoded email, locks button width, resets after 1.5 s, and announces repeat clicks', async () => {
  const h = setupCopy();
  await import(`./copy.ts?${++copyId}`);

  // Modifier keys leave mailto: default intact without touching clipboard.
  for (const mod of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
    assert.equal(h.fireClick({ [mod]: true }), false);
  }
  assert.equal(h.writes.length, 0);

  // First click copies address and clears live region before resolving.
  h.status.textContent = 'old';
  assert.equal(h.fireClick(), true);
  assert.equal(h.status.textContent, '');
  assert.equal(h.writes[0].text, 'hi@example.com');

  h.writes[0].resolve();
  await Promise.resolve();
  assert.equal(h.textSpan.style.width, '64px');
  assert.equal(h.textSpan.textContent, 'copied');
  assert.equal(h.status.textContent, 'email copied');

  // Repeat click before reset supersedes stale timer/resolve and re-announces.
  assert.equal(h.fireClick(), true);
  assert.equal(h.status.textContent, '');
  h.writes[1].resolve();
  await Promise.resolve();
  assert.equal(h.status.textContent, 'email copied');

  const activeTimer = [...h.timers.values()].at(-1);
  activeTimer?.();
  assert.equal(h.textSpan.textContent, 'email →');
  assert.equal(h.textSpan.style.width, '');
  assert.equal(h.status.textContent, '');
});

test('ignores stale write completions and falls back to mailto: on rejection unless superseded', async () => {
  const h = setupCopy();
  await import(`./copy.ts?${++copyId}`);

  h.fireClick();
  h.fireClick();
  h.writes[0].resolve();
  await Promise.resolve();
  // Stale first write must not show "copied" while second write is pending.
  assert.equal(h.textSpan.textContent, 'email →');

  // Stale rejection from first click also must not navigate.
  h.writes[1].resolve();
  await Promise.resolve();
  assert.equal(h.locationObj.href, 'https://vedaantrajoo.com/');

  // Rejection on the latest click falls back to mailto: link.
  h.fireClick();
  h.writes[2].reject(new Error('denied'));
  await Promise.resolve();
  assert.equal(h.locationObj.href, 'mailto:hi@example.com');
});

test('leaves link untouched when Clipboard API is unavailable', async () => {
  const h = setupCopy(false);
  await import(`./copy.ts?${++copyId}`);
  assert.equal(h.fireClick(), false);
  assert.equal(h.writes.length, 0);
});
