// A copy button on each code block, added here so without JS the block stays a plain <pre>.
// Copies the <code> text, reads "copied" or "failed" for 1.5 s, and updates the live region.
function setButtonLabel(doc: Document, button: HTMLButtonElement, text: string) {
  if (text === 'copy') {
    button.replaceChildren();
    const mark = doc.createElement('span');
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '⧉';
    button.append(mark);
    button.setAttribute('aria-label', 'Copy code');
  } else {
    button.textContent = text;
    button.setAttribute('aria-label', `Copy code, ${text}`);
  }
}

export function initCodeCopy(
  doc: Document = document,
  clipboard: Clipboard | undefined = navigator.clipboard,
  matches: (query: string) => { matches: boolean } = matchMedia,
) {
  const blocks = doc.querySelectorAll<HTMLPreElement>('.prose pre');
  const status = doc.querySelector<HTMLElement>('.prose + [aria-live]');
  if (!status || blocks.length === 0 || !clipboard || !matches('(scripting: enabled)').matches) {
    return;
  }
  let latest = 0;
  let announcer: HTMLButtonElement | undefined;
  for (const pre of blocks) {
    const button = doc.createElement('button');
    button.type = 'button';
    setButtonLabel(doc, button, 'copy');
    const box = doc.createElement('div');
    box.className = 'code';
    box.append(button);
    pre.before(box);
    let clicks = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (click: number, request: number, text: string, message: string) => {
      if (click !== clicks) {
        return;
      }
      setButtonLabel(doc, button, text);
      if (request === latest) {
        status.textContent = message;
        announcer = button;
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (click !== clicks) {
          return;
        }
        setButtonLabel(doc, button, 'copy');
        if (announcer === button) {
          status.textContent = '';
        }
      }, 1500);
    };
    button.addEventListener('click', () => {
      const click = ++clicks;
      const request = ++latest;
      status.textContent = '';
      clipboard.writeText((pre.querySelector('code') ?? pre).textContent ?? '').then(
        () => show(click, request, 'copied', 'copied'),
        () => show(click, request, 'failed', 'copy failed'),
      );
    });
  }
}
