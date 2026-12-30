# Architecture and speed pass

Branch `improve/arch-speed`, based on `main` at `22a2190` (M1–M4 + Spaces). Local only, not pushed. Everything
here was measured, not guessed; the tools are in `scripts/perf/` (see "How to re-measure" at the end).

## Setup for the numbers

- **Data:** a local anonymous Convex backend (`:3370/:3371`), the owner set up through the UI, then
  `scripts/perf/devSeed.ts`: 3 spaces (PAN 1,500 issues, WEB 800, OPS 300 = 2,600), 6 projects, 5 labels,
  ~12% sub-issues, descriptions of 0–1.5 kB of markdown, ~3,400 comments and ~7,750 activity rows. About two
  thirds of the issues are done or canceled, most of them more than 14 days ago, like a tracker that has been
  used for a while. PAN's list shows 600 issues (the open ones plus recently done).
- **Backend:** `scripts/perf/measure-backend.mjs` calls each function with `convex run` and reads Convex's own
  usage stats from `convex logs --jsonl` (documents read, bytes read, execution time) plus the size of the
  result. Cold cache (backend restarted first).
- **Bundle:** `scripts/perf/bundle-report.mjs` reads a `next build` (Turbopack doesn't print first-load JS):
  root main files + the route's layout and page chunks. `page-contents.mjs` attributes a page's bytes to
  packages through a source-map build.
- **Browser:** `scripts/perf/browser-perf.py` (Python Playwright, Chromium, **4× CPU throttling**) against
  `next build --profile --no-mangling && next start` (React's profiling build, readable names). Render counts
  come from a stub React DevTools hook that counts every component that actually ran in a commit. Key latency
  is the Event Timing API's duration for the keydown (input delay + handlers + render, up to the next paint).
  WebSocket bytes come from CDP.

## Baseline

### First-load JS per route (production build)

| Route | Raw | Gzip |
|---|---|---|
| every app route (`/`, `/sign-in`, `/sign-up`, `/setup`, `/spaces/[key]`, `/spaces/[key]/board`, `/issues/[key]`, `/my-issues`, `/settings/*`) | 1,784 kB | 550 kB |

Every route loads the same 11 chunks, because `apps/web/app/(app)/client-app.tsx` imports
`NavigationProvider`/`PantryProviders` from the `@pantry/app` barrel and the (app) layout then pulls in
every screen. The biggest chunk (789 kB raw / 239 kB gzip) is:

| Package | kB (raw) |
|---|---|
| prosemirror-view / -model / -transform / -state / -commands | 190 |
| @tiptap/core, markdown, extension-list, react, link, extensions | 152 |
| convex | 82 |
| packages/app screens + issues | 124 |
| marked (Tiptap markdown) | 39 |
| @dnd-kit/core (board only) | 38 |
| linkifyjs (Tiptap link) | 17 |
| better-auth + better-fetch | 24 |

So the sign-in page ships the markdown editor and the board's drag and drop.

### Backend (2,600 issues, cold cache)

| Call | Docs read | kB read | kB returned | ms |
|---|---|---|---|---|
| `workspace.current` | 29 | 6.9 | 4.3 | 3 |
| `issues.listBySpace` PAN (600 shown) | **1,509** | **1,990** | **767** | 84 |
| `issues.listBySpace` PAN `includeDone` | 1,509 | 1,990 | 1,931 | 84 |
| `issues.listBySpace` WEB | 808 | 1,038 | 368 | 42 |
| `issues.listMine` (sidebar, every page) | 470 | 608 | **602** | 23 |
| `issues.get` PAN-1200 | 12 | 5.5 | 4.7 | 7 |
| `issues.search` "board" | 21 | 22.5 | 5.5 | 7 |
| `issues.search` "42" | 7 | 4.4 | 0.8 | 6 |
| `mcp.listIssues` (no filter, 50) | 108 | 85 | 13 | 38 |
| `mcp.listIssues` space=OPS status="In Review" | **2,648** | **3,337** | 10.5 | **443** |
| `mcp.getIssue` PAN-1200 | 23 | 7.9 | 2.6 | 3 |
| `issues.move` → Done (top) | **839** | **1,133** | – | 40 |
| `issues.move` → Todo | 124 | 160 | – | 6 |
| `issues.update` priority | 3 | 3.1 | – | 2 |
| `issues.create` (Todo) | 129 | 160 | – | 6 |
| `mcp.updateIssue` status → In Progress | 199 | 236 | – | 8 |

Convex's per-function limits are 16 MiB read and 32,000 documents scanned. At this data shape
`listBySpace` reads ~1.3 kB per issue in the space, done or not, so a space with ~12,000 issues would stop
loading altogether; `mcp.listIssues` with a selective filter hits it at ~12,000 issues in the workspace; a move to
Done at a few thousand done issues in one space costs megabytes per drag.

### Browser (4× CPU, PAN list with 600 rows)

| Measure | Baseline |
|---|---|
| List load: components rendered / long tasks | 32,086 / 1,807 ms |
| List load: WebSocket data | 1,380 kB |
| **J / K on the list: keydown → paint** | **744 ms / 696 ms median** (31,172 components per press; every one of the 600 rows) |
| X on the list | 816 ms median |
| Someone else changes one issue's priority (server push) | **1,374 kB** over the socket, 600 rows re-render (31,431 components) |
| P quick edit → pick a priority (optimistic + server) | 2,400 row renders, 125,108 components, 770 kB over the socket |
| ⌘K palette open | 160 ms keydown, visible after 232 ms |
| Board load: components / long tasks | 9,571 / 596 ms |
| J on the board | 168 ms median (8,638 components per press) |
| Issue page load: WebSocket data | 615 kB (almost all of it `listMine` for the sidebar badge) |
| My issues load (469 rows): components / long tasks | 25,776 / 1,296 ms |

### Dev loop

| | Baseline |
|---|---|
| `pnpm turbo typecheck lint test --force` | 11.7 s wall (17 tasks, 44 s CPU) |
| Critical path | `ui#typecheck → backend#typecheck → app#typecheck → web#typecheck`, because `typecheck` and `lint` depend on `^typecheck`/`^lint` although nothing consumes their output (TypeScript reads sources) |
| Tests | backend 133 in 0.75 s; all fast |

## Findings, ranked (impact × effort)

| # | Finding | Evidence | Impact | Effort |
|---|---|---|---|---|
| 1 | **Every list row re-renders on every J/K/X and on every server update.** `IssueRow` isn't memoised, reads the selection from a context whose value is a new object on every cursor move, and Convex hands over brand-new objects for the whole result on every change. Each row is ~52 components (4 Base UI menu roots, tooltip, chips) | `issues/issue-row.tsx:40`, `issues/selection.tsx:225`, `screens/space.tsx:308`; 744 ms per J at 4× CPU | Very high | Medium |
| 2 | **`issues.listBySpace` reads every issue the space ever had and ships every description.** It collects each status column whole, then drops old done issues in code. Any write to any issue in the space re-sends the full result | `convex/issues.ts:36-49`; 1,509 docs / 2 MB read / 767 kB out; 1.37 MB pushed for one priority change | Very high | Low |
| 3 | **One client bundle for every route.** The barrel import in `client-app.tsx` puts all screens, Tiptap/ProseMirror/marked (~400 kB raw) and dnd-kit into the layout chunk | 1,784 kB raw / 550 kB gzip on `/sign-in` | High | Low–medium |
| 4 | **`placeInColumn` collects the whole target column** for every create and move (and the MCP status change), to find one or two neighbours. Also widens every write's read set, so concurrent writes to a column conflict | `convex/lib/issues.ts:139-183`; move → Done reads 839 docs / 1.1 MB | High | Low |
| 5 | **`issues.listMine` on every page (sidebar badge) returns full issues with descriptions** | `shell/app-shell.tsx:200`; 602 kB per page load and per change to one of my issues | High | Low (same fix as #2) |
| 6 | **MCP `list_issues` walks the whole workspace** newest-first and filters in code | `convex/mcp.ts:226-240`; 2,648 docs / 3.3 MB / 443 ms for `space=OPS status="In Review"` | Medium (agents call it a lot) | Low |
| 7 | **Board cards re-render on every J/K** (selection context, no memo) | `screens/board.tsx:485`; 168 ms per J | Medium | Low (with #1) |
| 8 | **Turbo serialises typecheck and lint** through `^typecheck` / `^lint` | `turbo.json`; 11.7 s wall | Medium (dev loop, CI) | Trivial |
| 9 | **Client and server copies of the same pure rules**: done/canceled categories, open categories, title normalisation | `issues/optimistic.ts:21-22,152`, `convex/lib/issues.ts:18`, `convex/lib/issues.ts:69` | Low (drift risk) | Low |
| 10 | `issues.search` with a bare number looks the key up space by space, one after another | `convex/issues.ts:149-155` | Low | Trivial |
| 11 | List rows mount 3–4 menu roots each even when closed (~52 components a row), so a 600-row list renders ~32k components on load | `issues/issue-row.tsx`, `issues/pickers.tsx` | Medium (load only, once #1 is fixed) | Medium, some risk |

Smaller things noticed, no action needed: no `as any`, one `as unknown as` (`convex-auth.tsx:113`, a typed
narrowing of the auth client for the cross-domain plugin, fine); `workspace.current` is cheap (29 docs) and
isn't invalidated by issue writes; `issues.get` and `mcp.getIssue` are already index-bounded; backend tests are
fast.

## What changed

One concern per commit; each message has its own measured effect.

| # | Commit | Finding |
|---|---|---|
| – | `9574062` Regenerate `convex/_generated` (the committed `api.d.ts` was missing `lib/avatar`) | housekeeping |
| – | `b68cdde` Baseline, findings and `scripts/perf` | – |
| 1 | `9bf5b12` `placeInColumn` reads the neighbours through the index, not the whole column | #4 |
| 2 | `5f7d116` `listBySpace` reads done/canceled columns from the 14-day cutoff on (new index `by_space_status_and_completed`); list rows (`listBySpace`, `listMine`, `get`'s sub-issues) without `description` | #2, #5 |
| 3 | `390cef3` MCP `list_issues` walks `by_space_and_updated` / `by_assignee_and_updated` when it can | #6 |
| 4 | `d51efee` `issues.search`: per-space key lookups in parallel | #10 |
| 5 | `d7fe244` Rows and cards memoised; selection as flags + stable callbacks; `useStable` keeps unchanged query rows identical; stable mutation functions; checkbox visibility in CSS; dnd-kit sensor options hoisted | #1, #7 |
| 6 | `f5f5648` Pages import `@pantry/app/screens/<name>`; `@pantry/app` and `@pantry/ui` are `sideEffects: false` | #3 |
| 7 | `582a302` + `bc55781` The markdown editor (Tiptap) loads on first use, preloaded when idle; no Suspense (see "A regression caught on the way") | #3 |
| 8 | `343e250` Turbo transit node: typecheck, lint and test run in parallel, cache still keyed on dependencies | #8 |
| 9 | `5a0543e` `convex/lib/rules.ts` (`@pantry/backend/rules`): one copy of `isTerminal`, open categories and title normalisation | #9 |
| 10 | `a2d7bac` `useLookups` builds from the parts it uses, so a new issue elsewhere doesn't re-render every row | fan-out found while measuring |
| 11 | `9fea658` List rows share one menu per picker (Base UI detached triggers) | #11 |
| – | `3f578ad` `scripts/perf/page-ready.py` | – |

Schema: three additive indexes (`issues.by_space_status_and_completed`, `by_space_and_updated`,
`by_assignee_and_updated`). No field changes and no migration; the transitional schema is untouched. The spec's
schema and function tables (§10b) list them.

## Results (same seeded data, same machine)

### Backend (cold cache)

| Call | Before: docs / kB read / kB out | After: docs / kB read / kB out |
|---|---|---|
| `issues.listBySpace` PAN (600 shown) | 1,510 / 1,990 / 768 | **609 / 796 / 342** |
| `issues.listBySpace` PAN `includeDone` | 1,510 / 1,990 / 1,931 | 1,510 / 1,990 / **878** |
| `issues.listBySpace` WEB | 808 / 1,038 / 368 | **304 / 383 / 169** |
| `issues.listMine` | 470 / 608 / 602 | 470 / 608 / **272** |
| `mcp.listIssues` space=OPS status="In Review" | 2,649 / 3,337 / 10.5 (261–443 ms) | **347 / 390** / 10.5 (15–19 ms) |
| `issues.move` → Done | 839 / 1,133 | **7 / 6.7** |
| `issues.move` → Todo | 125 / 160 | **7 / 4.4** |
| `issues.create` (Todo) | 130 / 160 | **11 / 4.1** |
| `mcp.updateIssue` status | 199 / 236 | **30 / 13.7** |
| `workspace.current`, `issues.get`, `issues.search`, `mcp.getIssue` | unchanged (already index-bounded) | |

What it means at scale: `listBySpace` now reads only open and recently closed issues, so years of done issues
cost nothing; `move`/`create` read a handful of documents however big a column gets; `list_issues` is bounded
by one space (or one person).

### First-load JS (production build; raw / gzip)

| Route | Before | After |
|---|---|---|
| `/sign-in`, `/sign-up`, `/setup` | 1,784 / 550 kB | **775–778 / 238–239 kB** |
| `/` (home), `/spaces/[key]`, `/issues/[key]`, `/my-issues`, `/settings/[section]` | 1,784 / 550 kB | **1,170–1,211 / 366–379 kB** |
| `/spaces/[key]/board` (only route with dnd-kit) | 1,784 / 550 kB | **1,261 / 396 kB** |
| Markdown editor chunk (loaded on first use or when idle) | in every route | 454 / 141 kB |

### Browser (profiling build, seeded PAN list of 600 rows)

Interactions, keydown → next paint (Event Timing), median:

| | Before 4× CPU | After 4× CPU | Before 1× | After 1× |
|---|---|---|---|---|
| J on the list | 688 ms (31,219 components, 601 rows) | **128 ms** (121 components, 2 rows) | 176 ms | **28 ms** |
| K on the list | 704 ms | **112 ms** | 168 ms | **24 ms** |
| X on the list | 744 ms | **176 ms** (1 row) | 208 ms | **40 ms** |
| J on the board | 144 ms (8,647 components) | **32 ms** (89) | 40 ms | **16 ms** |
| P quick edit, pick a priority | 704 ms, 1,803 row renders, 94k components | **152 ms**, 2 rows, 614 components | 200 ms | **32 ms** |
| ⌘K palette open | 152 ms | 144 ms | 40 ms | 48 ms |

Live updates (someone else's write while the PAN list is open):

| | Before | After |
|---|---|---|
| One issue's priority changes: socket data / rows re-rendered | 1,375 kB / 601 rows (31,478 components) | **619 kB / 1 row** (356 components) |
| An issue is created in another space | 4.6 kB / **601 rows** | 4.6 kB / **0 rows** |

Loads:

| | Before | After |
|---|---|---|
| List first render: components / long tasks at 4× | 32,133 / 1,852 ms | **20,134 / 1,548 ms** |
| My issues (469 rows): components / long tasks at 4× | 25,776 / 934 ms | **16,452 / 900 ms** |
| Board: long tasks at 4× | 767 ms | **435 ms** |
| Socket data on list load / issue load | 1,380 / 615 kB | **624 / 285 kB** |
| Esc from an issue back to the list, 1× (client navigation, list remounts) | 239 ms | **177 ms** |

Time to content on a fresh page load (`page-ready.py`, median of 5; 3 for cold):

| Screen | Warm cache 1× before → after | Warm 4× | **Cold cache, 40 ms / 1.5 MB/s, 1×** |
|---|---|---|---|
| List | 429 → 398 ms | 1,487 → 1,470 ms | **1,940 → 1,377 ms** |
| Board | 192 → 189 ms | 698 → 703 ms | **1,942 → 1,177 ms** |
| Issue | 95 → 94 ms | 296 → 275 ms | **1,435 → 924 ms** |
| My issues | 323 → 309 ms | 1,216 → 1,035 ms | **1,442 → 1,089 ms** |
| Sign-in | 40 → 38 ms | 90 → 81 ms | **722 → 465 ms** |

With a warm cache on localhost these are flat (within noise): what's left there is auth, the socket, and
building 600 rows of DOM. The bundle work shows on a first visit, which is every visit after a deploy.

### Dev loop

`pnpm turbo typecheck lint test --force`: **11.7 s → 5.4 s** wall (17 tasks). Tests: backend 133 → 136, app
57 → 64 (new: neighbour placement against the old whole-column rule for every anchor pair, list rows without
descriptions, the recent-done index path with and without `completedAt`, MCP space + assignee filters,
`reuseEqual`, description edits only on the issue page's cached copy).

## A regression caught on the way

The first version of the lazy editor used `React.lazy` + Suspense. Render counts and bundle sizes looked
great, but time to content on the issue page went from 100 ms to ~820 ms: React throttles revealing suspended
content (~300 ms), on top of the usual waits. `bc55781` replaced it with a small module-level loader that the
issue page waits on like it waits on its query; it's back to 94 ms (main: 95 ms). `page-ready.py` exists
because of this.

## Not done, and why

- **Virtualising the list.** The remaining list cost is 600 rows of real DOM (~33 components a row now). Windowing
  would break find-in-page, `scrollIntoView` for J/K, sticky group headers and the cursor's layout animation;
  high risk to approved behaviour for ~300 ms at 1× on very large lists.
- **Splitting `listBySpace` per status column** so a change re-sends one column instead of the list (619 kB per
  change on PAN now). Real bandwidth win for big spaces, but six subscriptions and optimistic updates over six
  results; worth it only if spaces this big are common.
- **Denormalised counters** (My issues badge without reading my open issues). `listMine` is shared with the
  My issues page and its optimistic updates keep the badge instant; a separate counter would lag.
- **Trimming more fields from list rows** (`workspaceId`, `creatorId`, `_creationTime`): ~20% more off the payload,
  but rows are `Doc` shapes throughout the app; not worth the type churn now.
- **Splitting big files** (`board.tsx` 640 lines, `issue.tsx` 600, `sidebar.tsx` 720): churn without a
  measurable gain; nothing in them is duplicated.
- **Motion's bundle (~135 kB raw)**: it's on every app screen for the layout animations (cursor, sidebar
  highlight); `LazyMotion` with `domMax` would move most of it to an async chunk but every app page needs it
  right away anyway.
- `packages/ui/src/components/scroll-area.tsx` is unused (stock shadcn). Left in the design system.
- **Narrowing the transitional schema**: out of scope (docs/MIGRATIONS.md, needs every instance migrated).

## Found, not changed (behaviour)

- **Enter on a focused row picker opens the issue instead of the menu.** Focusing a picker in a list row moves
  the cursor to that row, and the list's `open` shortcut then takes Enter (Space and ArrowDown open the menu).
  Same on `main`. The shortcut's own comment says Enter on a menu trigger should be that control's, so it's
  likely a bug: `issues/selection.tsx`, the `open` handler only lets Enter through when the target's row isn't
  the cursor. A one-line fix (only open when the target is the row's `[data-issue-focus]` link or the body), but
  it changes behaviour, so it's yours to decide.

## How it was verified

- `pnpm turbo typecheck lint test` (17/17) and `pnpm --filter @pantry/web build` pass.
- Browser regression on a production build (`next build && next start` on :3340, fresh local backend on
  :3370/:3371, Python Playwright/Chromium), no console errors except the one deliberately forced below:
  - setup → invite link → partner signs up with the pre-filled email and joins (2 members);
  - 6 issues through C + ⌘↵ (one with a markdown description); list J/K, X on two rows, S on the selection,
    P, I, D with a typed date, A; row pickers by mouse (priority, status, assignee, due date quick pick, typed date,
    clear) and keyboard (Space/ArrowDown, arrows + Enter, Esc returns focus to the row's trigger); issue panel and
    new-issue dialog pickers;
  - URL filter `?status=in-progress` narrows the list, survives a reload and carries to the board; board drag
    Todo → Done; board J;
  - issue page description, a comment with ⌘↵; ⌘K by key (`PAN-3`) and by title words; My issues;
  - optimistic move with server replies held 1.5 s: shows in 32 ms; with the mutation's args rewritten in transit
    so the validator refuses it, it rolls back to the old status with "Couldn't move the issue." and nothing stuck;
  - MCP client SDK with a token created in Settings → API tokens: 7 tools listed; `get_issue`,
    `get_space_context`, `update_issue` (status), `add_comment`, `create_sub_issue` (PAN-7 under PAN-1),
    `list_issues` by space + status and by assignee, a bad status name returning the valid names; the issue page
    shows the comment and changes "via MCP"; after revoking the token in the UI, `/api/mcp` answers 401.
- Not verified: Safari/Firefox, mobile widths, screen readers by ear, the Tauri app (`apps/desktop` imports from
  the `@pantry/app` barrel, which still exports every screen; it typechecks), anything on a deployed instance.

## Opening Home without a loading state (29 Dec 2026, PAN-53)

On localhost a round trip is free, so October's numbers above miss this one. With 80 ms per round trip
(`slow-proxy.mjs`, 40 ms each way) five requests ran one after another, each started by the answer to the one before:

| Request | Started | Answered |
|---|---|---|
| session | 137 ms | 331 ms |
| Convex token | 331 ms | 544 ms |
| the socket signs in, `setup.status` | 544 ms | 637 ms |
| `workspace.current` | 638 ms | 726 ms |
| `issues.listMine`, `inbox.list` | 758 ms | 860 ms |

"Loading…" came up at 530 ms, for 200 ms, on every single open.

What changed:

- **The last visit opens the app** (`packages/app/src/last-visit.ts`). The shell's and Home's queries are kept in
  localStorage for the signed-in session, and are on screen until the live ones arrive.
- **Token and session at the same time** where this device had a session before (`convex-auth.tsx`).
- **The shell's queries go out together** as soon as there is a session (`prewarmShell`).
- The "Loading…" hint waits 1 s instead of 0.4 s, so it no longer flashes on a normal first visit.

`first-paint.py`, production build, 80 ms round trips, 471 issues assigned to me, median of 7:

| Home filled in | Before | After |
|---|---|---|
| Coming back | 845 ms, "Loading…" 7 of 7 | 148 ms, 0 of 7 |
| Coming back, 4× CPU | 883 ms, 7 of 7 | 231 ms, 0 of 7 |
| First visit | 856 ms, 7 of 7 | 662 ms, 0 of 7 |

The other pages open their shell from the last visit and ask for their own data without waiting for the member
check (`page-ready.py`, same setup, median of 7, ms):

| Page | Before 1× | After 1× | Before 4× | After 4× |
|---|---|---|---|---|
| List (600 issues) | 1,210 | 788 | 2,046 | 1,707 |
| Board | 906 | 516 | 1,199 | 876 |
| Issue | 853 | 446 | 957 | 611 |
| My issues (471 issues) | 1,023 | 466 | 1,680 | 1,611 |
| Sign-in | 314 | 311 | 338 | 345 |

Home with an empty HTTP cache and `--cold`'s slower line: 1,366 ms before, 623 ms after.

`page-ready.py` itself was wrong until now: `wait_for_selector` checks with pauses of up to 500 ms, so content that
landed just after a check counted as up to half a second late. It now takes the time inside the page. October's times
to content above were taken the old way, so don't compare new ones with them.

Not done: asking for the token early on a device with no session yet. It would save a round trip once per device,
and cost every signed-out visitor a failed request.

## Where it stands two months later (29 Dec 2026, PAN-26)

The same tools and the same 2,600 issues as in October, plus what has been added since: four chefs, 243 runs, 9 open
questions and 120 issues waiting for my review, half of them from a chef. "October" is the result column of the tables above, "now" is 0.1.43
with PAN-53.

### Backend: as in October, except the new Needs you

| Call | October: docs / kB read / kB out | Now |
|---|---|---|
| `issues.listBySpace` PAN | 609 / 796 / 342 | 629 / 811 / 354 |
| `issues.listMine` | 470 / 608 / 272 | 429 / 557 / 248 |
| `issues.move` → Done | 7 / 6.7 / – | 7 / 6.8 / – |
| `issues.create` | 11 / 4.1 / – | 11 / 4.9 / – |
| `mcp.listIssues` space=OPS status="In Review" | 347 / 390 / 10.5 | 348 / 409 / 10.2 |
| **`inbox.list`** (new, open on every page for the sidebar's count) | – | **361 / 418 / 121** |
| `chefs.list` (new, open on every page) | – | 16 / 10.7 / 1.4 |
| `chefs.get` (new, a chef's page) | – | 176 / 218 / 22 |

A chef that waits for work writes down when it looks next 6 to 12 times an hour. Each time, every open tab gets all of
`inbox.list` again: **123 kB sent and 418 kB read to say that a chef is still there**. With two chefs that's 1.5 to
3 MB an hour for each open tab.

### Interactions: a third to two thirds slower, with the same number of rows drawn

Keydown → next paint, median:

| | October 4× | Now 4× | October 1× | Now 1× |
|---|---|---|---|---|
| J on the list | 128 ms (2 rows) | 184 ms (2 rows) | 28 ms | 48 ms |
| K on the list | 112 ms | 160 ms | 24 ms | 48 ms |
| X on the list | 176 ms (1 row) | 304 ms (1 row) | 40 ms | 72 ms |
| J on My issues | – | 172 ms (2 rows) | – | 40 ms |
| J on the board | 32 ms | 44 ms (2 cards) | 16 ms | 24 ms |
| P quick edit | 152 ms | 272 ms | 32 ms | 64 ms |
| ⌘K palette open | 144 ms | 264 ms | 48 ms | 80 ms |

React does no more than before, so what grew is the browser's part: style, layout and paint of 600 rows. The board
keeps cards that are off screen out of that (`content-visibility`) and stays fast.

One issue changing still redraws one row and sends the whole list (606 kB). Needs you renders **32,196 components**
for 120 reviews, because all rows draw again on every update and every row mounts its own "Send back" dialog and status menu.

### First-load JS (gzip)

| Route | October | Now |
|---|---|---|
| `/sign-in` | 239 kB | 240 kB |
| `/spaces/[key]`, `/my-issues` | 366–379 kB | 425 kB |
| `/issues/[key]` | 366–379 kB | 413 kB |
| `/` | 366–379 kB | 393 kB |
| `/spaces/[key]/board` | 396 kB | 431 kB |
| `/settings/[section]` | 366–379 kB | **441 kB** |
| `/needs-you`, `/chefs/[id]` | – | 400 kB, 409 kB |

What's in the list page (1,336 kB raw): Next and React 441, Base UI 179, Motion 140, Convex 84, dnd-kit 38 (only on
the board in October), Sonner 34, tailwind-merge 27, cmdk with its Radix dialog 46 (the dialog is gone since PAN-71),
and 200 of Pantry's own. The settings page has the importer on top: 80 kB raw with the CSV parser, on every settings page.

### Targets

| Target | Now | Issue |
|---|---|---|
| J, K and X on 600 rows: under 50 ms at 1× | 48, 48, 72 ms | PAN-33 |
| One issue changing draws only its own row or card | met | – |
| A chef that waits sends an open tab under 5 kB each time | 123 kB | PAN-31 |
| An ordinary page doesn't load what only Needs you shows | 121 kB of it | PAN-31 |
| Settings pages load no importer | 80 kB raw | PAN-32 |
| No page grows without somebody deciding it | nothing checks it | PAN-35 |

"No page above October" isn't one of them: part of the growth is features people use on the first screen (dragging in
the list, chefs in the sidebar). PAN-35 holds the sizes where they are after PAN-32 instead.

## The sidebar only gets what it shows (29 Dec 2026, PAN-31)

`inbox.list` was one query for two things that change at very different times: what waits for me (hundreds of documents,
changes when issues do) and how my chefs are doing (a few documents, changes whenever a chef says it's there). It's now
three: `inbox.count` for the sidebar's number, `inbox.waiting` for the page, and `inbox.chefs` for both.

That alone wasn't enough, because who reviews and who merges depends on whether a chef has ever checked in, which is on
its token, and a waiting chef wrote to that same token. Those writes now go to a row of their own (`chefPolls`).

| | Before: docs / kB read / kB out | After |
|---|---|---|
| On every page | `inbox.list` 361 / 418 / 121 | `inbox.count` 269 / 318 / 0; `inbox.chefs` 20 / 11.6 / 2.5 |
| On Needs you | the same | also `inbox.waiting` 350 / 409 / 118 |
| **A waiting chef says it's there** (6 to 12 times an hour each): read / sent to each tab | **429 kB / 123 kB** | **22 kB / 4.3 kB** |
| Socket data on any page load | 735 kB (list), 382 kB (issue) | 617 kB, 263 kB |
| Needs you: components / long tasks at 4× | 32,196 / 1,340 ms | 6,499 / 545 ms |

- The number still changes at once: 217 ms after "Move to Done", with 80 ms round trips.
- Needs you opens as fast as before from its link (210 to 430 ms with 120 reviews, both), which asks for the page's data
  when it's pointed at or focused.
- A reload of Needs you got slower with this change, 241 → 523 ms (720 → 946 ms at 4×), and that was only noticed two
  issues later: the list was no longer kept on the device. The page now keeps it itself, and opens with it only if it's
  as long as the sidebar's number says: **228 ms, 637 ms at 4×**. Run all of `page-ready.py` after a change, not only
  the screens it was about.
- **My issues stays one query.** Its number changes the moment you do something because it's counted from the list the
  app has already changed. A count from the server would lag by a round trip.
- `inbox.count` still reads whole issues, since Convex can't read part of a document. It only runs again when an issue
  in review, a space, a member or a decision changes, or a chef's agent starts.

## The importer and two dialogs load on demand (29 Dec 2026, PAN-32)

`packages/app/src/lib/on-demand.ts` is the Markdown editor's loader for anything. With it, these are no longer in the
pages themselves:

- **The import screens, five adapters and the CSV parser.** They load when the owner opens Settings → Import and
  export, so picking a source opens it within a frame. What the list of sources says is in `import/source-list.ts`.
- **The new chef and new space dialogs,** which every page had for a button somewhere. They load once the browser is
  idle, or at once when somebody is quicker.

First-load JS, gzip:

| Route | Before | Importer only | With both dialogs |
|---|---|---|---|
| `/settings/[section]` | 441 kB | 415 kB | **407 kB** (1,386 → 1,272 kB raw) |
| `/` | 393 kB | 397 kB | **383 kB** |
| `/spaces/[key]`, `/my-issues` | 425 kB | 429 kB | **422 kB** |
| `/spaces/[key]/board` | 431 kB | 436 kB | **428 kB** |
| `/issues/[key]` | 413 kB | 417 kB | **408 kB** |
| `/sign-in` | 240 kB | 241 kB | 241 kB |

**Every split costs the other pages something:** the importer alone made each of them 4 kB bigger, because Turbopack
cuts the code both share into more files (19 became 24) and those compress less well. So a split has to save well
over that, and has to be measured on pages it isn't about. That's why the chef setup window (5 kB, only on a chef's
page) stays where it is.

## What keeps it this way (29 Dec 2026, PAN-35)

- **A limit for every page,** in `apps/web/page-sizes.json`: first-load JS in gzipped kB, about 8 kB above what it is
  today. `pnpm check` reads the build it just made and fails when a page is over, with by how much and how to see what's
  in it. It takes 0.1 s. With the Markdown editor imported on the sign-in page it says "/sign-in loads 383 kB: 133 kB
  over its limit of 250 kB".
- **Reads that don't grow,** in `convex/bounded.test.ts`: creating, moving, changing and listing issues in a space where
  every column has more issues than one call may read there. With one whole-column read put back, five of them fail.

There are no timing tests: shared machines are too noisy for them.

## Long lists skip what's off screen (29 Dec 2026, PAN-33)

React drew one or two rows per key press all along; the browser laid out and painted all 621 of them. Rows now have
`skip-offscreen` (globals.css, `content-visibility: auto`), like the board's cards had. And a row mounts less: the empty
due date's picker comes when the pointer first gets there, and the tick box is one button instead of Base UI's
checkbox with its hidden input.

| | Before | After |
|---|---|---|
| J, K on the list: 1× / 4× | 48, 48 / 184, 160 ms | **16, 16 / 48, 40 ms** |
| X on the list | 72 / 304 ms | **24 / 64 ms** |
| J on My issues | 40 / 172 ms | 24 / 40 ms |
| P quick edit | 64 / 272 ms | 24 / 80 ms |
| Opening the list (621 rows), 80 ms round trips | 787 / 1,804 ms | **561 / 1,130 ms** |
| Opening My issues (428 rows), the same | 440 / 1,520 ms | **269 / 818 ms** |
| Components for the list | 22,887 | 18,659 |

- **The cursor's row doesn't skip.** Skipping clips a row to its own box, and the cursor's highlight glides in from the
  row before.
- **Safari before 26 goes without** and stays as it was: there, Cmd+F can't find skipped text. That was already so for the
  board's cards, which now follow the same rule.
- **Nothing on a row swaps under the pointer.** The first version drew a stand-in for the tick box until the pointer
  came; a quick click or a tap then landed on an element that was just being replaced, and did nothing.
- Checked in Chromium 145 and Playwright's WebKit 26.0: finding text far down, 60 quick J presses, the gliding highlight,
  sticky headers, dragging by mouse (with scrolling) and keyboard, the menus, taps on a tablet, and the same pixels with and
  without skipping. Not checked: Safari itself, Firefox.
- **Not virtualised.** It would break Cmd+F, and the numbers don't ask for it. What's left when a list opens is three
  menu triggers a row, which Base UI renders twice each.

## A change sends a quarter less (29 Dec 2026, PAN-34)

A live list is sent whole when one issue in it changes. Its rows carried four fields that only the issue page shows
(`workspaceId`, `creatorId`, `number` and `_creationTime`), next to the description that was already left out.

| | Before | After |
|---|---|---|
| `issues.listBySpace` PAN, 621 rows | 354 kB, 584 bytes a row | **266 kB, 439 bytes a row** |
| `issues.listMine`, 428 rows | 248 kB | **188 kB** |
| One of my issues changes while its list is open (both are sent) | 606 kB | **456 kB** |
| Socket data for opening the list | 617 kB | 467 kB |

- **Not split into a query per status.** The biggest space on our own instance has had 260 issues in its life, so its list
  is at most 111 kB, and done issues leave it after 14 days. A split would send one or two columns instead, but every
  instant update would have to work across six results. Worth another look when a space has around 1,000 open issues.
- What's left is mostly ids: status, space, labels, assignee and project. A list needs all of them.
- Status changes still show at once (about 25 ms after the click) and go back when the server refuses (108 ms, with 80 ms
  round trips). A tab that is still open on the version before works with the new server.
- A test holds the fields of a row, so a new one is added on purpose.

## Measuring what other installs feel (30 Dec 2026, PAN-57)

Everything above was measured on localhost, or with one delay for everything. That hides what people wait for most: a
click asks a server function for the page, and every reload waits for a sign-in check that goes through one too. How
long that takes depends on where someone hosts Pantry, so `topo-proxy.mjs` rebuilds three kinds of install:

| ms from request to answer | near | split | far |
|---|---|---|---|
| Files from the CDN | 20 | 47 | 40 |
| Ready-made pages | 25 | 52 | 45 |
| Pages made per request | 50 | 163 | 255 |
| Sign-in check through a server function | 80 | 300 | 285 |
| Sign-in check straight to Convex | 50 | 120 | 255 |
| Live connection, one way | 10 | 34 | 100 |

- **near:** the person, the functions and Convex in one region. What a new install in the US gets.
- **split:** the functions in Washington, Convex and the person in Europe. Measured on a live install on 29 Dec 2026,
  except the sign-in check straight to Convex.
- **far:** the functions and Convex together, the person on another continent.

`near` and `far` are estimates put together from distances, not measurements. A change should help in all three.

### Starting point for round two (PAN-55)

Production builds of `54cf04d`, Chromium on a fast laptop, median of 7. "173 rows" is OPS and "621 rows" is PAN in the
seeded data. The first two sizes are what we aim for; 621 is the stress test.

| From click to content | near | split |
|---|---|---|
| Open an issue (173 rows) | 139 ms | 301 ms |
| Back to the list (173 rows) | 175 ms | 333 ms |
| List to board (173 rows) | 135 ms | 263 ms |
| Board to list (173 rows) | 149 ms | 274 ms |
| Open an issue (621 rows) | 162 ms | 336 ms |
| Back to the list (621 rows) | 349 ms | 479 ms |
| Another space (173 rows) | 183 ms | 334 ms |
| Space to My issues | 191 ms | 173 ms |
| My issues to Home | 42 ms | 37 ms |
| Home to Settings | 92 ms | 184 ms |
| Settings to a space | 181 ms | 326 ms |

Every one of these downloads 261 to 618 kB over the live connection, because each screen builds the sidebar again.

| Reloading, files cached | near | split |
|---|---|---|
| Home | 100 ms | 129 ms |
| List (173 rows) | 349 ms | 744 ms |
| Board (173 cards) | 320 ms | 731 ms |
| Issue | 278 ms | 686 ms |

## Round two: moving around, reloading and waiting (30 Dec 2026, PAN-54 to PAN-71)

Same data, machine and way of measuring as the starting point above. Production builds of `aba1f4b`, median of 7.

| From click to content | near | split | far |
|---|---|---|---|
| Open an issue (173 rows) | 139 → **47** ms | 301 → **51** ms | **147** ms |
| Back to the list (173 rows) | 175 → **94** ms | 333 → **95** ms | **92** ms |
| List to board (173 rows) | 135 → **76** ms | 263 → **81** ms | **75** ms |
| Board to list (173 rows) | 149 → **87** ms | 274 → **86** ms | **85** ms |
| Open an issue (621 rows) | 162 → **70** ms | 336 → **83** ms | **146** ms |
| Back to the list (621 rows) | 349 → **245** ms | 479 → **249** ms | **251** ms |
| Another space (173 rows) | 183 → **96** ms | 334 → **97** ms | **99** ms |
| Space to My issues | 191 → 175 ms | 173 → 176 ms | 161 ms |
| My issues to Home | 42 → 36 ms | 37 → 40 ms | 37 ms |
| Home to Settings | 92 → **23** ms | 184 → **23** ms | **23** ms |
| Settings to a space | 181 → **84** ms | 326 → **83** ms | **85** ms |

`far` had no starting point. None of these moves asks the web server for a page any more. They download 0 to 9 kB
instead of 261 to 618; a space nobody opened yet still costs its list (127 kB for 300 rows). What's left is drawing, so
the distance hardly counts. Two waits stay: opening an issue from far away (title and properties are there at once, the
text follows after 147 ms), and My issues, which draws every row of the seeded owner.

| Reloading, files cached | near | split | far |
|---|---|---|---|
| Home | 100 → 97 ms | 129 → 131 ms | 119 ms |
| My issues | **252** ms | **281** ms | **272** ms |
| List (173 rows) | 349 → **178** ms | 744 → **209** ms | **201** ms |
| List (621 rows) | **324** ms | **357** ms | **346** ms |
| Board (173 cards) | 320 → **161** ms | 731 → **192** ms | **184** ms |
| Issue | 278 → **117** ms | 686 → **149** ms | **141** ms |

That's what the device kept from the last visit. Something it never opened waits for the database as before, but not
for a page made on request.

| Other waits | Before | Now |
|---|---|---|
| A Mac slept 2 minutes, until a change made elsewhere shows (near / split / far) | 57.2 s | **76 / 170 / 452 ms** |
| The same after 16 minutes, with a sign-in token that ran out (near) | 57.4 s | **162 ms** |
| After 2 minutes, when the network needs 2 s to come back (near) | 57.2 s | **2.1 s**, those 2 included |
| New issue: the dialog starts to close (40 ms each way) | 158 ms | **4 ms** |
| Ticking a filter or "Group by" (173 rows) | 260 ms (split) | **34 and 37 ms** (far; up to 82 when all rows come back) |
| Needs you, Move to Done (40 ms each way) | 163 ms | **30 ms** |
| ⌘K: the first matching issue after a key (near) | 190 ms | **9–18 ms** |
| Deleting 20 issues in the list of 621 (near) | 1.8 s | **265 ms** |
| An agent's `get_issue` (40 ms each way) | 184 ms | **93 ms** |
| An agent's `check_in` (40 ms each way) | 320 ms | **110 ms** |

On a Mac the clock that Convex's timers use stands still during sleep, so its 60 seconds of silence only start to count
after waking. Where the clock runs on, waking took 226 ms and takes 77 now.

20 comments at once on different issues all go through, and so do 20 new issues at once in one space (100 of 100 with
the client's own retries, the slowest after 2.6 s).

**Targets of PAN-55, on a list of 173:**

- Any move under 100 ms: met, except to My issues. Opening an issue under 60 ms: met near and split, not far.
- No page request and no sidebar data when moving around: met.
- Reloading a list, board or issue under 300 ms: met.
- A click on a filter, Create or Needs you shows in under 80 ms: met, but for one click of 14 on a filter, at 82.
- Page sizes from PAN-35: met. The 15 kB of the palette's dialog library paid for what came in: the list is 422 kB as
  before, the board 429 (428), an issue 411 (408), sign-in 247 (241).

**Not measured:** a live install after these changes, real Safari and Firefox (only WebKit, Safari's engine, and not for
speed), a real phone, a laptop that really slept (the script suspends the page and holds back its connection), the Mac
app, and Vercel's gain from the direct sign-in check (PAN-61); a plain Next server gains nothing from that one.

## How to re-measure

```bash
# local backend on 3370/3371, owner set up in the browser at http://localhost:3340, then:
bash scripts/perf/seed.sh                         # 2,600 issues over 3 spaces, four chefs (copied in, run, removed)
node scripts/perf/measure-backend.mjs             # docs / bytes per call (restart convex dev first: cold cache)
NEXT_DIST_DIR=.next-size npx next build           # in apps/web, then:
node scripts/perf/bundle-report.mjs apps/web/.next-size
node scripts/perf/page-contents.mjs /sign-in      # what's in one page (builds it with source maps)
# profiling build for render counts: NEXT_PUBLIC_CONVEX_URL=… npx next build --profile --no-mangling
python3 scripts/perf/browser-perf.py http://localhost:3340 owner.json --cpu 4 --json out.json
python3 scripts/perf/page-ready.py http://localhost:3340 owner.json --cpu 1,4 [--cold]
# with real round trips: build with NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3380 and
# NEXT_PUBLIC_CONVEX_SITE_URL=http://127.0.0.1:3381, run next start on 3341, then:
node scripts/perf/slow-proxy.mjs --ms 40 3340:3341 3380:3370 3381:3371
python3 scripts/perf/first-paint.py http://localhost:3340 owner.json --cpu 1
# with the distances of a real install (near, split or far), from the same build:
# (--direct-sign-in: like a Vercel install since PAN-61, where sign-in checks go straight to Convex)
node scripts/perf/topo-proxy.mjs split --web 3340:3341 --convex 3380:3370 --direct-sign-in
python3 scripts/perf/nav.py http://localhost:3340 owner.json --json nav.json   # moves inside the open app
python3 scripts/perf/reload.py http://localhost:3340 owner.json                # reloading, files cached
python3 scripts/perf/wake.py http://localhost:3340 owner.json --asleep 120     # waking a tab that slept
```
