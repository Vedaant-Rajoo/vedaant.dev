import assert from 'node:assert/strict';
import { test } from 'node:test';
import { subject } from '../data/not-found';
import { initNotFound } from './not-found';

test('initNotFound populates #path and appends the encoded subject to #report', () => {
  const pathEl = { textContent: '' };
  const reportEl = { href: 'mailto:hi@example.com' };
  const doc = {
    getElementById: (id: string) => {
      if (id === 'path') {
        return pathEl;
      }
      if (id === 'report') {
        return reportEl;
      }
      return null;
    },
  } as unknown as Document;

  initNotFound(doc, '/missing/page name');
  assert.equal(pathEl.textContent, '/missing/page name');
  assert.equal(
    reportEl.href,
    `mailto:hi@example.com?subject=${encodeURIComponent(subject('/missing/page name'))}`,
  );

  // Safely tolerates a DOM lacking either element.
  initNotFound({ getElementById: () => null } as unknown as Document, '/x');
});
