import { type Share, tag } from '../data/coding';

function setSlotText(node: Element, selector: string, text: string) {
  const target = node.querySelector(selector);
  if (target) {
    target.textContent = text;
  }
}

function fillSlot(
  element: Element | undefined,
  name: string | undefined,
  i: number,
  width: number,
) {
  if (!element) {
    return;
  }
  element.toggleAttribute('data-other', name === 'other');
  setSlotText(element, '[data-mix-name]', name ?? (i ? '' : '—'));
  setSlotText(element, '[data-mix-percent]', width ? `${width}%` : '');
}

export function defineLanguageMix(
  registry: Pick<CustomElementRegistry, 'define'> = customElements,
  Base: typeof HTMLElement = HTMLElement,
  doc: Document = document,
) {
  registry.define(
    'language-mix',
    class extends Base {
      static observedAttributes = ['data-shares'];
      tags?: Record<string, string>;
      lastShares: string | null = null;

      connectedCallback() {
        const details = this.querySelector('details');
        const closeOutside = (node: EventTarget | null) => {
          if (details?.open && !details.contains(node as Node)) {
            details.open = false;
          }
        };
        doc.addEventListener('keydown', (event) => {
          if ((event as KeyboardEvent).key !== 'Escape') {
            return;
          }
          // Escape hides an open tooltip until the pointer leaves the mix (WCAG 1.4.13), and closes
          // the open legend (returning focus to summary only when Escape came from inside it).
          if (this.querySelector('[data-mix-segment]:hover')) {
            this.toggleAttribute('data-quiet', true);
          }
          if (details?.open) {
            const inside = details.contains(event.target as Node);
            details.open = false;
            if (inside) {
              details.querySelector('summary')?.focus();
            }
          }
        });
        this.onpointerleave = () => this.toggleAttribute('data-quiet', false);
        // A click outside or tabbing past the open legend closes it so it never obscures the credit link below.
        doc.addEventListener('click', (event) => closeOutside(event.target));
        details?.addEventListener('focusout', (event) =>
          closeOutside((event as FocusEvent).relatedTarget),
        );
      }

      attributeChangedCallback() {
        const raw = this.getAttribute('data-shares') ?? '[]';
        if (raw === this.lastShares) {
          return;
        }
        this.lastShares = raw;
        // The hub validates and strips the response before setting this attribute.
        const shares: Share[] = JSON.parse(raw);
        const glyphs: Record<string, string> =
          this.tags ?? JSON.parse(this.getAttribute('data-tags') ?? '{}');
        this.tags = glyphs;
        const bar = this.querySelector('[data-mix-bar]');
        const root =
          bar && typeof bar.cloneNode === 'function' ? (bar.cloneNode(true) as Element) : this;
        const items = this.querySelectorAll('li');
        let x = 0;
        // Each bar segment with its tooltip, and the legend row of the same share.
        root.querySelectorAll('[data-mix-segment]').forEach((slot, i) => {
          const share = shares[i];
          const width = share?.percent ?? 0;
          slot.setAttribute('style', `--x: ${x}; --w: ${width}`);
          setSlotText(slot, '[data-mix-tag]', share ? tag(glyphs, share.name) : '');
          fillSlot(slot, share?.name, i, width);
          fillSlot(items[i], share?.name, i, width);
          x += width;
        });
        if (bar && root !== this) {
          bar.replaceWith(root);
        }
      }
    },
  );
}
