import { checkedRow, checkField, type Reading } from '../../src/data/shelf-live';
import { read } from '../answer';

// Hardcover's reading row: user 191390 is the owner's public id, so no `me` query is needed.
// The Function sends HARDCOVER_TOKEN. Status 2 is "currently reading", and privacy_setting_id 1
// limits results to public books. The latest updated book and its latest read win; the outer limit
// only trims the answer.
export const hardcover = 'https://api.hardcover.app/v1/graphql';
export const readingQuery = `{
  user_books(
    where: { user_id: { _eq: 191390 }, status_id: { _eq: 2 }, privacy_setting_id: { _eq: 1 } }
    order_by: { updated_at: desc }
    limit: 1
  ) {
    updated_at
    book { title release_year contributions { contribution author { name } } }
    user_book_reads(order_by: { id: desc }, limit: 1) { started_at progress_pages }
  }
}`;

interface Contribution {
  contribution?: unknown;
  author?: { name?: unknown } | null;
}

// Maps a parsed Hardcover answer: the current book; undefined when none is current; null when the
// body is not one, has GraphQL errors, or its book has no title or credited name. The creator is
// the book's authors, a contribution without a role or "Author"; when it lists none of those,
// everyone credited, in Hardcover's order.
export function toReading(body: unknown): Reading | undefined | null {
  const { data, errors } = (body ?? {}) as { data?: { user_books?: unknown }; errors?: unknown };
  const books = data?.user_books;
  if (errors !== undefined || !Array.isArray(books)) {
    return null;
  }
  if (books.length === 0) {
    return undefined;
  }
  const { book, user_book_reads: reads } = (books[0] ?? {}) as {
    book?: { title?: unknown; contributions?: unknown } | null;
    user_book_reads?: unknown;
  };
  const credits = book?.contributions;
  if (!Array.isArray(credits) || !Array.isArray(reads)) {
    return null;
  }
  const authors = (credits as Contribution[]).filter(
    (credit) => credit?.contribution == null || credit.contribution === 'Author',
  );
  const creator = (authors.length > 0 ? authors : (credits as Contribution[]))
    .map((credit) => credit?.author?.name)
    .filter((name) => checkField('creator', name))
    .map((name) => (name as string).trim())
    .join(', ');
  const readEntry = (reads[0] ?? {}) as { started_at?: unknown; progress_pages?: unknown };
  const started = typeof readEntry.started_at === 'string' ? readEntry.started_at.slice(0, 10) : '';
  const page = readEntry.progress_pages;
  return checkedRow('reading', {
    title: typeof book?.title === 'string' ? book.title.trim() : book?.title,
    creator,
    ...(checkField('date', started) && { started: started.slice(0, 7) }),
    ...(checkField('page', page) && { page }),
  } as Reading);
}

// /api/activity's reading row: the book the owner is reading on Hardcover, in shelf.json's
// `reading` shape, or null as the row when none is current; null for no answer.
// `token` is HARDCOVER_TOKEN, with read:me, read:library and read:catalog scopes.
export async function load(token: string | undefined): Promise<{ reading: Reading | null } | null> {
  if (!token) {
    return fail('no HARDCOVER_TOKEN');
  }
  try {
    // 3 s for the request and its body, under the hub's 5 s.
    const response = await fetch(hardcover, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: readingQuery }),
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return fail(`HTTP ${response.status}`);
    }
    const value = toReading(JSON.parse(await read(response, 65_536)));
    return value === null ? fail('unexpected body') : { reading: value ?? null };
  } catch (error) {
    // The name only: an error's message can quote a request, and with it the token.
    return fail(error instanceof Error ? error.name : 'unknown error');
  }
}

function fail(reason: string) {
  console.warn(`reading: no value from Hardcover (${reason})`);
  return null;
}
