import type { CollectionEntry } from 'astro:content';

type Project = CollectionEntry<'projects'>;

export const intro =
  'Things I built, newest first. Rows with a case study open it; the rest go straight to the repo.';

// A body of at least this many words is a case study; a draft's counts only in `astro dev`.
const CASE_STUDY_WORDS = 500;
export const hasCaseStudy = ({ body = '', data }: Project, dev = import.meta.env.DEV) =>
  (dev || !data.draft) && body.split(/\s+/).filter(Boolean).length >= CASE_STUDY_WORDS;

export const confidentialNote = (project: Project) =>
  project.data.confidential ? 'no repo · confidential' : undefined;

export const externalLinks = ({ data }: Project): { label: string; href: string }[] => {
  if (data.confidential) {
    return [];
  }
  const links: { label: string; href: string }[] = [];
  if (data.repo) {
    links.push({ label: 'repo', href: data.repo });
  }
  if (data.prs) {
    links.push({ label: 'my PRs', href: data.prs });
  }
  return links;
};

// Where a row links: its case study, else its repo unless the work is confidential, else
// nowhere.
export const rowHref = (project: Project, dev = import.meta.env.DEV) =>
  (hasCaseStudy(project, dev) && `/projects/${project.id}`) ||
  (!project.data.confidential && project.data.repo) ||
  undefined;

export const rowLinks = (project: Project, href = rowHref(project), dev = import.meta.env.DEV) => [
  ...(hasCaseStudy(project, dev) && href ? [{ label: 'case study', href }] : []),
  ...externalLinks(project),
];

export const newestFirst = (a: Project, b: Project) =>
  b.data.year - a.data.year || a.id.localeCompare(b.id);
