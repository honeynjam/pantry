# packages/app: client-only screens

The React screens shared by apps/web and the Mac app (apps/desktop). The root AGENTS.md still applies; these rules
are on top of it.

## Rules

- Client-only: no next/* imports, no server components. It must build statically for Tauri. Routing goes through
  the helpers in src/navigation.tsx and src/routes.ts; src/routes.ts stays a plain module (no "use client") so
  server pages in apps/web can import it.
- The app's screens are in one table (src/screens/app-screens.tsx), by what `screenAt` (src/routes.ts) reads from the
  address. `EntryGate` and `AppShell` are mounted once around it and stay mounted on a move, so a screen brings only its
  title, actions and body, and sets the tab's name with `useDocumentTitle`. A new screen needs its address in
  `screenAt`, a line in the table and a page in apps/web/app/(app)/(screens) that brings its code; with a key in its
  address, also a line in apps/web/lib/ready-made.ts. What's in the shell keeps its state from one screen to the next:
  reset it there if it shouldn't.
- Rows and cards get `Link` and `navigate` from `useStableNavigation`: `useNavigation` draws them all again whenever the
  address changes.
- No business logic here: read and write through the Convex functions in packages/backend.
- Optimistic updates always build new objects; never mutate what localStore.getQuery returns. Issue writes go
  through src/issues/actions.ts so every view gets the same behaviour. Creating one is in src/issues/create-issue.ts,
  because the shell has that on every page.
- What the app opens with is kept on the device (src/last-visit.ts), and only through src/use-kept-query.ts, which lists
  the queries and keeps only what the server has confirmed. When the result of one changes shape, a test fails: raise
  `KEPT_SHAPE` and run `pnpm --filter @pantry/app kept-shape`. The copies belong to one session: sign out only through
  `useSignOut`, which counts on this device even if the server never hears of it and names the sessions it ends (a tab
  that wakes up late must not end the next one), and never keep anything on a page that also serves signed-out visitors.
- Nothing that came from a copy may be changed until it's live: a save would overwrite what's newer. Put `Editing`
  around it and `EditControls` around the controls; what isn't a form control asks `useCanEdit` (src/issues/editing.tsx).
  Only what changes something: writing a comment or a new issue works before that. A page built on `useKeptResult` gets
  `live` for it. Dragging goes through `useDragSensors` (src/issues/drag-sensors.ts), which is always set up and asks on
  the press, because a touch sensor that comes later never listens.
- A change or delete on an issue's page also goes to the lists the browser keeps (`tellLists`, `dropIssue`), or the old
  row is back for a moment when the list opens.
- A page that opens from its copy is drawn in one go with the shell, which only then finds out it's on a phone. What
  measures itself has to do it again when `useSidebar().isSheet` changes.
- The Convex client comes from `createLiveConvex` (src/live-connection.ts), never `new ConvexReactClient`: it notices
  when the connection died while the computer slept. Its tests also pin `initialAuthTokenReuse`, which Convex calls
  experimental; run them before you update Convex. scripts/perf/wake.py measures waking.
- Queries that stay live without a screen go through `useHeldQueries` (src/lib/held-queries.ts), never Convex's
  `prewarmQuery`, which goes on after signing out. A held list is sent again on every change to it, so hold few and not
  for long. What a page waits for is fetched when its link looks like it's next: add it to `fetchAhead`
  (src/shell/fetch-ahead.ts), not to the link.
- A form closes on the click, not on the answer. What was typed in it goes to a `createUnsent` store (src/lib/unsent.ts)
  first, and comes back from there when the server refuses it or the page was reloaded before the answer.
- An action that takes its own button away at once (a row that leaves, a dialog that closes) calls `ignoreSecondClick`
  (src/lib/second-click.ts). Without it, a double click also hits what's under the pointer next.
- Heavy parts that few visits need load through `onDemand` (src/lib/on-demand.ts), never React.lazy or Suspense, which
  held the issue page back for 300 ms. Each one makes every other page a few kB bigger, so measure them all.
- Rows and cards of long lists have `skip-offscreen` (packages/ui globals.css), stay memoised, and mount only what's
  visible. It clips them to their own box, so nothing in them may stick out. Never swap an element for another one on
  hover: a quick click gets lost.
- Issue keys can be long (10 letters and any number), so never give one a fixed width. In a list, use
  `<IssueKey column>` and put `keyColumn(keys)` in the list's `style`: the column fits the longest key.
- A list, My issues and a board open where someone was when they come back to them (src/issues/list-place.ts). Going back
  is `navigate(address, { back: true })`. A sticky header or bar over the rows needs its height as `scroll-pt`/`scroll-pb`
  on what scrolls, or J and K hide the marked row under it.
- Keyboard shortcuts are registered only through the shortcut registry in packages/app (it also drives the ? help).
- Build screens from packages/ui components and tokens, animate with its motion tokens, and give every animation
  a reduced-motion branch (packages/ui/AGENTS.md).

## Working here

- Tests are vitest (`pnpm test`). Check UI changes in light and dark, and with reduced motion on.
