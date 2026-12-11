import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  confidentialNote,
  externalLinks,
  hasCaseStudy,
  newestFirst,
  rowHref,
  rowLinks,
} from './projects';

type Project = Parameters<typeof hasCaseStudy>[0];

function makeProject(
  overrides: Partial<Project['data']> & { id?: string; body?: string; words?: number } = {},
): Project {
  const { id = 'demo', body, words = 0, ...data } = overrides;
  return {
    id,
    body: body ?? Array.from({ length: words }, () => 'word').join(' '),
    data: {
      title: 'Demo',
      summary: 'A project',
      year: 2026,
      start: '2026-01',
      status: 'active',
      stack: [],
      draft: false,
      confidential: false,
      repo: 'https://github.com/example/demo',
      ...data,
    },
  } as Project;
}

test('hasCaseStudy enforces 500 words and hides drafts in production builds', () => {
  assert.equal(hasCaseStudy(makeProject({ words: 499 }), false), false);
  assert.equal(hasCaseStudy(makeProject({ words: 500 }), false), true);
  assert.equal(hasCaseStudy(makeProject({ words: 600, draft: true }), false), false);
  assert.equal(hasCaseStudy(makeProject({ words: 600, draft: true }), true), true);
});

test('rowHref, confidentialNote, externalLinks, and rowLinks consolidate confidentiality rules', () => {
  const caseStudy = makeProject({
    id: 'site',
    words: 500,
    prs: 'https://github.com/example/site/pulls',
  });
  assert.equal(rowHref(caseStudy, false), '/projects/site');
  assert.equal(confidentialNote(caseStudy), undefined);
  assert.deepEqual(externalLinks(caseStudy), [
    { label: 'repo', href: 'https://github.com/example/demo' },
    { label: 'my PRs', href: 'https://github.com/example/site/pulls' },
  ]);
  assert.deepEqual(rowLinks(caseStudy, '/projects/site', false), [
    { label: 'case study', href: '/projects/site' },
    { label: 'repo', href: 'https://github.com/example/demo' },
    { label: 'my PRs', href: 'https://github.com/example/site/pulls' },
  ]);

  const repoOnly = makeProject({ words: 10 });
  assert.equal(rowHref(repoOnly, false), 'https://github.com/example/demo');
  assert.deepEqual(rowLinks(repoOnly, 'https://github.com/example/demo', false), [
    { label: 'repo', href: 'https://github.com/example/demo' },
  ]);

  const secretStudy = makeProject({
    id: 'work',
    words: 550,
    confidential: true,
    prs: 'https://github.com/example/work/pulls',
  });
  assert.equal(rowHref(secretStudy, false), '/projects/work');
  assert.equal(confidentialNote(secretStudy), 'no repo · confidential');
  assert.deepEqual(externalLinks(secretStudy), []);
  assert.deepEqual(rowLinks(secretStudy, '/projects/work', false), [
    { label: 'case study', href: '/projects/work' },
  ]);

  const secretRow = makeProject({ id: 'closed', words: 0, confidential: true });
  assert.equal(rowHref(secretRow, false), undefined);
  assert.deepEqual(rowLinks(secretRow, undefined, false), []);
});

test('newestFirst orders by descending year then ascending project id', () => {
  const items = [
    makeProject({ id: 'zeta', year: 2025 }),
    makeProject({ id: 'beta', year: 2026 }),
    makeProject({ id: 'alpha', year: 2026 }),
  ];
  assert.deepEqual(
    items.toSorted(newestFirst).map((item) => item.id),
    ['alpha', 'beta', 'zeta'],
  );
});
