# Commit messages

Commits use scoped subjects, as in Linux, Git, Go, and nixpkgs:

    <scope>: <description>

    Optional body: why the change was made.

    Co-Authored-By: Name <email>

- The scope names the area the change touches: a directory or file that exists
  in the repository, at any depth, without extension, and always lowercase,
  even when the file name is not (`fish`, `nvim`, `bootstrap` for
  `bin/bootstrap`, `brewfile` for `Brewfile`, `readme` for `README.md`). Nest
  with `/` (`fish/conf.d`), name two areas with `, ` (`fish, nvim`), and use
  `treewide` for repository-wide changes.
- No type words: not `feat(fish):`, not `chore:`. Older history uses
  Conventional Commits (`type(scope): ...`); do not copy it.
- The description is imperative ("add", not "added" or "adds"), starts with a
  lowercase word, and has no trailing period. Later words keep their case.
- The whole subject is at most 72 characters.
- The body is optional plain prose or short bullets, after a blank line.
  Trailers such as Co-Authored-By or Signed-off-by go last, after another
  blank line.
- Merge, revert, and fixup!/squash!/amend! subjects that git writes pass as-is.

- good: `fish: add tmux sessionizer keybind`
- good: `fish/conf.d: cache zoxide init output`
- good: `bootstrap: install native arm64 steam instead of the intel cask`
- good: `brewfile: add the zed cask and sort Brewfile`
- good: `fish, nvim: switch both to the gruvbox theme`
- good: `treewide: drop zig tooling`
- bad: `feat(fish): add tmux sessionizer keybind` (type word)
- bad: `chore: prune gitignore entries` (`chore` is not a path; use `gitignore:`)
- bad: `Brewfile, fish: add direnv` (scopes are lowercase: `brewfile, fish:`)
- bad: `fish: Added a keybind.` (capitalized, past tense, trailing period)

# Local workspace

`.local/` is gitignored scratch space shared by the owner and agents. Read it
for context; never commit it or copy secrets out of it.

- `.local/design/`: Claude Design exports (HTML, zips, screenshots). Treat them
  as reference input: extract each zip into its own new folder and never run
  scripts or build tools from inside it.
- `.local/plans/`: plans and specs.
- `.local/memory/`: notes, decisions, and context worth keeping across sessions.

# Design

Source of truth: the MVP pages in `.local/design/ledger/extracted/pages/`
(scope `21-*`, gates `07-*`). `.local/design/ledger/ledger_design_system.md`
only names tokens and components; where it differs, the pages win.

- Tailwind is v4 via `@tailwindcss/vite`, never the doc's v3 config. At most 12
  dependencies and 20 components; share a component only on its second use.
- Style only through the tokens in `src/styles/tokens.css`, named as in the
  doc's §4.2 (plus the code colours `--c-code-keyword` and `--c-code-string`,
  and the neutral ramp `--c-ramp-1` to `--c-ramp-5` for data marks), with no
  arbitrary values: literal durations escape the reduced-motion reset.
  Mockup markup and inline styles show intent, not code.
- Contrast in both themes, hex fallbacks included, on `--c-bg`: body ≥15:1,
  secondary ≥8:1, meta ≥4.5:1, live text ≥4.6:1, non-text (link underlines and
  every ramp step included, empty heatmap days excepted) ≥3:1; on the row hover
  fill (`--c-surface`) body text may drop to 14:1, and code-block text is
  secondary (≥8:1). Measure after token edits (`bun scripts/contrast.ts`); the
  doc's light `--c-live` and light hex `--c-fg-2` fail.
- `--c-live` (green) marks only live state. No icon set; use text glyphs.
- Home has no photo, CTA button, social-icon row or © line, and nothing on it
  expands except the `<details>` folding older work roles.
- Separate with 1px `--c-line` and whitespace, not cards or shadows. Set width
  per page (40rem; 56rem on `/projects`, `/now` and `/shelf`), not on `body`.
- The clock is the theme button: it cycles light → dark → system, never by time
  of day. A `<script is:inline>` in `<head>` restores `data-theme` from
  localStorage before paint; system means no attribute.
- Content lives in `src/content/` and `src/data/`, never in components.
- Pages are prerendered and complete with JS off: live widgets show their
  build-time value, never a spinner or error text.
- The browser fetches only the site's own `/api/*`, from one `<presence-hub>`
  per page; never a third-party API or WebSocket. The one third-party load is
  the artwork image itself, a Cover Art Archive 250px thumbnail (including its
  Internet Archive redirects). Those thumbnails are exempt from NFR-P7's 20 KB
  target; do not reject them for their byte size or a missing Content-Length
  header.
- Two `/api/*` endpoints exist, each a Pages Function in `functions/api/`,
  built by Cloudflare with the pages, from the same commit: `/api/now-playing`
  and `/api/activity`. Only they run a Function, so static requests stay free;
  modules beside them (`functions/answer.ts`, `functions/sources/`) export no
  `onRequest*`, so they are no routes. `_headers` never applies to a Function,
  so each sets its own headers. Each serves GET only, ignores the query string
  and answers with its committed snapshot's shape and nothing more. When nothing
  usable comes back, it answers 200 `null` with `no-store`, never a 5xx.
- A success carries `public, max-age=N, s-maxage=N` and `Expires`, so the Cache
  API and the browser keep it alike and a poll or another page within N seconds
  runs no Function. A hit keeps the `Date` and `Expires` its answer was made
  with and adds `Age`. The hub polls at `Expires`, at least a minute apart, so
  N alone sets each endpoint's cadence.
- The now-playing Function reads ListenBrainz's public `/1/user/{user}/playing-now`
  and, when idle, `/1/user/{user}/listens?count=1` (no token needed) and keeps a
  successful answer 60 s. It looks up artwork through MusicBrainz release search
  and Cover Art Archive thumbnails, caching each lookup (a found URL also in the
  `ARTWORK` KV namespace, when bound) and keeping MusicBrainz requests at least
  1.1 seconds apart within each isolate; a failed or slow lookup, or a slow KV
  read, only leaves `artwork` `null`.
- The activity Function answers
  `{ coding, contributions, reading, lastWatched, listening }` from five
  sources in `functions/sources/`, run at once: WakaTime's
  `summaries` of the last 7 days, `users/current` and
  `users/current/stats/last_30_days` with `WAKATIME_API_KEY`; GitHub's GraphQL
  contribution calendar with `CONTRIBUTIONS_TOKEN`; Hardcover with
  `HARDCOVER_TOKEN`; the public
  Letterboxd diary feed; ListenBrainz's public
  `/1/stats/user/{user}/release-groups?range=this_week&count=1`. It keeps an
  answer with all five a day (86,400 s). A failed source is left out, so only
  its widget keeps its text, and the answer is kept 600 s; a shelf row is
  `null` when nothing is current, which is a value.
- `coding` is a daily snapshot: the time ("that day", never "today") and top
  language of the newest of the last 7 days (in `site.timeZone`) with at least
  a minute of coding, `—` only when none has one, and the last heartbeat's
  minute only when it falls on that day; plus the rolling 30-day top five
  languages and `other`, with space reserved to avoid layout shifts. It never
  exposes a project, branch, file or editor name.
- `contributions` is `{ end, days }`: the public profile's contribution count
  for each UTC day, oldest first, from the Sunday 52 weeks before the Sunday
  of `end`'s week to `end`, the day the answer was made (365 to 371 counts).
  Levels and the total are derived from the counts. It never names a
  repository, and a window with no activity is a value.
- A page asks `/api/activity` once per poll, from one feed its own script adds
  to the hub: on `/now`, `src/scripts/now-feed.ts` for the coding,
  contributions, reading and last-watched cells, added by the coding cell's
  script so the page needs no script of its own; on `/shelf`, the three rows'.
  No other page loads either feed; the two share `shelf-live.ts`'s row checks
  and texts, one chunk both pages load.
- Each value in a feed's answer is checked on its own: one left out, or one
  that fails its check, keeps its widget's last value while the others update,
  and a shelf row's `null` is a value.
- Read secrets only from the host's environment: through `astro:env/server` at
  build, because `import.meta.env` inlines them, and from `context.env` in a
  Function, never from `import.meta.env`, `process.env` or a global. Never
  commit, log or print a secret. The build must pass with every API down and
  every secret unset, from committed snapshots.
- Client JS ≤5 KB gz per page, 7 KB on `/now`: no UI framework,
  `<ClientRouter />` or page transitions. Try CSS first, then a plain
  `<script>` or a custom element.
- LCP ≤1.8s on Lighthouse's mobile test; CLS 0, live-state changes included.
  Never animate the LCP element (measure it: a hero line, not the name) except
  by a mark's background swipe, which moves no text. Never animate the name.
- Load fonts with the Astro Fonts API, not `@fontsource` imports. The faces are
  `font-display: block`, and the theme restore hides `<body>` until
  `document.fonts.ready` or 3 s, whichever comes first, so a page whose fonts
  arrive in time first paints in them. The 3 s escape is deliberate; a font
  arriving after it can shift text. Preload
  Geist sans and Geist Mono on every page, and the hero's one serif word only on
  home; at most 3 font requests and 90 KB total. Keep each weight axis cut to the
  weights the pages render (sans 400 to 700, mono 400 to 500).
- While the page is hidden, `html::before` and `html::after` draw the loading
  ghost (design L1) in `global.css`: shapes only, never text, from tokens.
  `Base`'s `hero` and `crumb` props and the page's column pick its shapes. After
  a layout change near the top of a page, check that the ghost still lands on
  the loaded page at 1280, 390 and 320 px.
- Targets ≥44px, except a link inside a line of prose, which keeps the line's
  height (WCAG 2.5.8's inline exception). No horizontal scroll at 320px, and
  the nav wraps instead of collapsing into a hamburger.
- The nav words are the spec's four, `projects · writing · now · shelf`, and
  a word never links to a 404. Below 640px the words' boxes have no gap, so
  the fourth word does not grow the header.
- After UI changes, run `bun run check` and `bun run build`, then view light,
  dark and system themes, reduced motion and JS off.
