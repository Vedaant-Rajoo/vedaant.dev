// Shiki renders bare <pre tabindex="0" data-language="..."> blocks with no accessible name.
// Labelling each scrollable code region satisfies WCAG 2.4.6 / axe region naming.
export function labelCodeBlocks(html: string): string {
  return html.replace(/<pre\b([^>]*)>/gi, (tag, attrs: string) => {
    if (/\baria-label(?:ledby)?\s*=/i.test(attrs)) {
      return tag;
    }
    const lang = /\bdata-language="([^"]+)"/i.exec(attrs)?.[1];
    const label =
      lang && /^[a-z0-9_+#.-]+$/i.test(lang) && !/^(?:plaintext|text)$/i.test(lang)
        ? `${lang} code`
        : 'Code block';
    return `<pre${attrs} role="region" aria-label="${label}">`;
  });
}
