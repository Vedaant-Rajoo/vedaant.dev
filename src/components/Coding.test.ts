import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { tag, tags } from '../data/coding';

// Only the DOM operations used by language-mix; execute its real script without shipping a test hook.
class Element {
  attributes = new Map<string, string>();
  classes = new Set<string>();
  listeners = new Map<string, ((event: unknown) => void)[]>();
  textContent = '';
  classList = {
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, force: boolean) => {
      if (force) {
        this.classes.add(name);
      } else {
        this.classes.delete(name);
      }
    },
  };
  constructor(readonly children: Record<string, Element[]> = {}) {}
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  toggleAttribute(name: string, force: boolean) {
    if (force) {
      this.attributes.set(name, '');
    } else {
      this.attributes.delete(name);
    }
  }
  querySelectorAll(selector: string) {
    return this.children[selector] ?? [];
  }
  // undefined when nothing matches, where the DOM gives null: the script tests ':hover' for it.
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0];
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }
  dispatch(type: string, event: unknown) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

type Mix = Element & {
  attributeChangedCallback(): void;
  connectedCallback(): void;
  onpointerleave(): void;
};

// The language-mix class from the component's real script, with `document` for its listeners.
function defineMix(document = {}) {
  const source = readFileSync('src/components/Coding.astro', 'utf8');
  const script = source.split('<script>')[1].split('</script>')[0];
  let Mix!: new () => Mix;
  runInNewContext(
    ts.transpile(script.slice(script.indexOf("customElements.define('language-mix'"))),
    {
      tag,
      document,
      HTMLElement: Element,
      customElements: {
        define: (_: string, element: typeof Mix) => {
          Mix = element;
        },
      },
    },
  );
  return Mix;
}

function checkSlot(
  segment: Element,
  item: Element,
  row: [string, number, number] | undefined,
  i: number,
) {
  const [name, percent, x] = row ?? ['', 0, 100];
  const other = name === 'other' ? '' : null;
  assert.equal(segment.getAttribute('data-other'), other);
  assert.match(segment.getAttribute('style') ?? '', new RegExp(`--w: ${percent}$`));
  if (row) {
    assert.equal(segment.getAttribute('style'), `--x: ${x}; --w: ${percent}`);
  }
  assert.equal(segment.querySelector('[data-mix-tag]').textContent, row ? tag(tags, name) : '');
  assert.equal(segment.querySelector('[data-mix-name]').textContent, name || (i === 0 ? '—' : ''));
  assert.equal(segment.querySelector('[data-mix-percent]').textContent, row ? `${percent}%` : '');
  assert.equal(item.querySelector('[data-mix-name]').textContent, name || (i === 0 ? '—' : ''));
  assert.equal(item.querySelector('[data-mix-percent]').textContent, row ? `${percent}%` : '');
  assert.equal(item.getAttribute('data-other'), other);
}

test('language mix updates empty, populated, reduced and cleared slots', () => {
  const source = readFileSync('src/components/Coding.astro', 'utf8');
  assert.match(source, /<time data-coding="time" datetime=\{value.at\}>/);
  const Mix = defineMix();
  const segments = Array.from(
    { length: 6 },
    () =>
      new Element({
        '[data-mix-tag]': [new Element()],
        '[data-mix-name]': [new Element()],
        '[data-mix-percent]': [new Element()],
      }),
  );
  const legend = Array.from(
    { length: 6 },
    () =>
      new Element({
        '[data-mix-name]': [new Element()],
        '[data-mix-percent]': [new Element()],
        svg: [new Element()],
      }),
  );
  const mix = new Mix();
  mix.setAttribute('data-tags', JSON.stringify(tags));
  mix.children['[data-mix-segment]'] = segments;
  mix.children.li = legend;
  for (const layout of [
    [],
    [
      ['TypeScript', 60, 0],
      ['Go', 30, 60],
      ['other', 10, 90],
    ],
    [['Go', 100, 0]],
    [],
  ] as [string, number, number][][]) {
    mix.setAttribute(
      'data-shares',
      JSON.stringify(layout.map(([name, percent]) => ({ name, percent }))),
    );
    mix.attributeChangedCallback();
    for (const [i, segment] of segments.entries()) {
      checkSlot(segment, legend[i], layout[i], i);
    }
  }
});

test('language mix closes its legend and quiets its tooltips as connectedCallback wires', () => {
  const listeners: Record<string, (event: { key?: string; target: Element }) => void> = {};
  const Mix = defineMix({
    addEventListener: (type: string, listener: (typeof listeners)[string]) => {
      listeners[type] = listener;
    },
  });
  let focused = false;
  const summary = Object.assign(new Element(), {
    focus: () => {
      focused = true;
    },
  });
  const row = new Element();
  const outside = new Element();
  const details = Object.assign(new Element({ summary: [summary] }), {
    open: true,
    contains: (node: Element) => node === summary || node === row,
  });
  const mix = new Mix();
  mix.children.details = [details];
  mix.connectedCallback();
  const press = (key: string, target: Element) => listeners.keydown({ key, target });

  // A click on a row or focus moving inside keeps it open; Escape from outside closes without
  // moving focus, Escape from inside focuses the summary, and focusout outside closes it.
  listeners.click({ target: row });
  details.dispatch('focusout', { relatedTarget: row });
  assert.deepEqual([details.open, focused], [true, false]);
  press('Escape', outside);
  assert.deepEqual([details.open, focused], [false, false]);
  details.open = true;
  press('Escape', summary);
  assert.deepEqual([details.open, focused], [false, true]);
  details.open = true;
  focused = false;
  listeners.click({ target: outside });
  assert.deepEqual([details.open, focused], [false, false]);
  details.open = true;
  details.dispatch('focusout', { relatedTarget: outside });
  assert.deepEqual([details.open, focused], [false, false]);

  // Escape quiets the tooltips only over a segment, until the pointer leaves the whole mix.
  press('Escape', outside);
  assert.equal(mix.getAttribute('data-quiet'), null);
  mix.children['[data-mix-segment]:hover'] = [new Element()];
  press('Enter', outside);
  assert.equal(mix.getAttribute('data-quiet'), null);
  press('Escape', outside);
  assert.equal(mix.getAttribute('data-quiet'), '');
  mix.onpointerleave();
  assert.equal(mix.getAttribute('data-quiet'), null);
});

test('language mix skips unchanged shares, caches tags and replaces mix bar for zero CLS', () => {
  const Mix = defineMix();
  const segments = () =>
    Array.from(
      { length: 6 },
      () =>
        new Element({
          '[data-mix-tag]': [new Element()],
          '[data-mix-name]': [new Element()],
          '[data-mix-percent]': [new Element()],
        }),
    );
  const firstBar = new Element({ '[data-mix-segment]': segments() });
  let replacedWith: Element | undefined;
  let clones = 0;
  Object.assign(firstBar, {
    cloneNode: (deep?: boolean) => {
      assert.equal(deep, true);
      clones++;
      const copy = new Element({ '[data-mix-segment]': segments() });
      return copy;
    },
    replaceWith: (node: Element) => {
      replacedWith = node;
    },
  });
  const legend = Array.from(
    { length: 6 },
    () =>
      new Element({
        '[data-mix-name]': [new Element()],
        '[data-mix-percent]': [new Element()],
        svg: [new Element()],
      }),
  );
  const mix = new Mix();
  mix.children['[data-mix-bar]'] = [firstBar];
  mix.children.li = legend;
  let tagReads = 0;
  const origGet = mix.getAttribute.bind(mix);
  mix.getAttribute = (name: string) => {
    if (name === 'data-tags') {
      tagReads++;
    }
    return origGet(name);
  };
  mix.setAttribute('data-tags', JSON.stringify(tags));
  mix.setAttribute('data-shares', JSON.stringify([{ name: 'TypeScript', percent: 100 }]));
  mix.attributeChangedCallback();
  assert.equal(clones, 1);
  assert.ok(replacedWith);
  assert.equal(
    replacedWith.querySelectorAll('[data-mix-segment]')[0].querySelector('[data-mix-name]')
      .textContent,
    'TypeScript',
  );

  // Unchanged shares do not re-clone or re-write DOM.
  mix.attributeChangedCallback();
  assert.equal(clones, 1);

  // A new share value updates without re-reading data-tags.
  mix.children['[data-mix-bar]'] = [replacedWith];
  let secondReplace: Element | undefined;
  Object.assign(replacedWith, {
    cloneNode: () => new Element({ '[data-mix-segment]': segments() }),
    replaceWith: (node: Element) => {
      secondReplace = node;
    },
  });
  mix.setAttribute('data-shares', JSON.stringify([{ name: 'Go', percent: 100 }]));
  mix.attributeChangedCallback();
  assert.equal(tagReads, 1);
  assert.ok(secondReplace);
  assert.equal(
    secondReplace.querySelectorAll('[data-mix-segment]')[0].querySelector('[data-mix-tag]')
      .textContent,
    '.go',
  );
});
