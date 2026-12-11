// Splits rendered now.md HTML by "## label" headings, skipping HTML comments and empty sections.
export function parseNowSections(html: string) {
  const [, ...parts] = html.replace(/<!--[\s\S]*?-->/g, '').split(/<h2 id="[^"]*">([^<]*)<\/h2>/);
  return Array.from({ length: Math.floor(parts.length / 2) }, (_, i) => ({
    label: parts[2 * i],
    html: parts[2 * i + 1].trim(),
  })).filter(({ html: content }) => content.replace(/<[^>]*>/g, '').trim() !== '');
}
