import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initCodeCopy } from './code-copy';

class MockNode {
  textContent: string | null = '';
  children: MockNode[] = [];
  attributes = new Map<string, string>();
  className = '';
  type = '';
  onBefore?: (node: MockNode) => void;
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  append(node: MockNode) {
    this.children.push(node);
  }
  replaceChildren(...nodes: MockNode[]) {
    this.children = nodes;
  }
  before(node: MockNode) {
    this.onBefore?.(node);
  }
}

class MockPre extends MockNode {
  constructor(private readonly codeText: string) {
    super();
  }
  querySelector(selector: string) {
    return selector === 'code' ? ({ textContent: this.codeText } as MockNode) : null;
  }
}

class MockButton extends MockNode {
  listeners: Record<string, (() => void)[]> = {};
  addEventListener(type: string, fn: () => void) {
    this.listeners[type] ??= [];
    this.listeners[type].push(fn);
  }
  click() {
    for (const fn of this.listeners.click ?? []) {
      fn();
    }
  }
}

function makeDoc(preTexts: string[], hasStatus = true) {
  const status = hasStatus ? new MockNode() : null;
  const boxes: MockNode[] = [];
  const pres = preTexts.map((text) => {
    const pre = new MockPre(text);
    pre.onBefore = (node) => boxes.push(node);
    return pre;
  });
  const doc = {
    createElement(tag: string) {
      return tag === 'button' ? new MockButton() : new MockNode();
    },
    querySelectorAll(selector: string) {
      return selector === '.prose pre' ? pres : [];
    },
    querySelector(selector: string) {
      return selector === '.prose + [aria-live]' ? status : null;
    },
  } as unknown as Document;
  return { doc, status, boxes };
}

test('initCodeCopy injects buttons, handles copy success/failure, and coordinates shared status', async () => {
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  const timers = new Map<number, () => void>();
  let nextId = 0;
  globalThis.setTimeout = ((fn: () => void) => {
    timers.set(++nextId, fn);
    return nextId;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => {
    timers.delete(id);
  }) as typeof clearTimeout;

  try {
    let shouldFail = false;
    const copied: string[] = [];
    const { doc, status, boxes } = makeDoc(['const a = 1;', 'const b = 2;']);
    const clipboard = {
      writeText: async (text: string) => {
        if (shouldFail) {
          throw new Error('denied');
        }
        copied.push(text);
      },
    } as unknown as Clipboard;

    initCodeCopy(doc, clipboard, () => ({ matches: true }));
    assert.equal(boxes.length, 2);
    const btn1 = boxes[0].children[0] as MockButton;
    const btn2 = boxes[1].children[0] as MockButton;
    assert.equal(btn1.getAttribute('aria-label'), 'Copy code');
    assert.equal(btn1.children[0].textContent, '⧉');

    btn1.click();
    await Promise.resolve();
    assert.deepEqual(copied, ['const a = 1;']);
    assert.equal(btn1.textContent, 'copied');
    assert.equal(btn1.getAttribute('aria-label'), 'Copy code, copied');
    assert.equal(status?.textContent, 'copied');

    shouldFail = true;
    btn2.click();
    await Promise.resolve();
    assert.equal(btn2.textContent, 'failed');
    assert.equal(status?.textContent, 'copy failed');

    // First button's reset timer must not clear the second button's status announcement.
    const [t1, t2] = [...timers.values()];
    t1();
    assert.equal(btn1.getAttribute('aria-label'), 'Copy code');
    assert.equal(status?.textContent, 'copy failed');
    t2();
    assert.equal(btn2.getAttribute('aria-label'), 'Copy code');
    assert.equal(status?.textContent, '');
  } finally {
    globalThis.setTimeout = realSet;
    globalThis.clearTimeout = realClear;
  }
});

test('initCodeCopy exits without injecting buttons when clipboard or scripting is absent', () => {
  const { doc, boxes } = makeDoc(['code']);
  initCodeCopy(doc, undefined, () => ({ matches: true }));
  initCodeCopy(doc, { writeText: async () => {} } as unknown as Clipboard, () => ({
    matches: false,
  }));
  assert.equal(boxes.length, 0);
});
