# packages/app: client-only screens

The React screens shared by apps/web and the Mac app (apps/desktop). The root AGENTS.md still applies; these rules
are on top of it.

## Rules

- Client-only: no next/* imports, no server components. It must build statically for Tauri. Routing goes through
  the helpers in src/navigation.tsx and src/routes.ts; src/routes.ts stays a plain module (no "use client") so
  server pages in apps/web can import it.
- No business logic here: read and write through the Convex functions in packages/backend.
- Optimistic updates always build new objects; never mutate what localStore.getQuery returns. Issue writes go
  through src/issues/actions.ts so every view gets the same behaviour.
- What the app opens with is kept on the device (src/last-visit.ts), and only through `useKeptQuery`
  (src/use-kept-query.ts lists the queries). It belongs to one session: sign out only through `useSignOut`, and never
  keep anything on a page that also serves signed-out visitors.
- Heavy parts that few visits need load through `onDemand` (src/lib/on-demand.ts), never React.lazy or Suspense, which
  held the issue page back for 300 ms. Each one makes every other page a few kB bigger, so measure them all.
- Rows and cards of long lists have `skip-offscreen` (packages/ui globals.css), stay memoised, and mount only what's
  visible. It clips them to their own box, so nothing in them may stick out. Never swap an element for another one on
  hover: a quick click gets lost.
- Issue keys can be long (10 letters and any number), so never give one a fixed width. In a list, use
  `<IssueKey column>` and put `keyColumn(keys)` in the list's `style`: the column fits the longest key.
- Keyboard shortcuts are registered only through the shortcut registry in packages/app (it also drives the ? help).
- Build screens from packages/ui components and tokens, animate with its motion tokens, and give every animation
  a reduced-motion branch (packages/ui/AGENTS.md).

## Working here

- Tests are vitest (`pnpm test`). Check UI changes in light and dark, and with reduced motion on.
