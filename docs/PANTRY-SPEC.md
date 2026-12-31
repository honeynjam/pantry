# Pantry — MVP spec

> **Name decided (Kris, 26 Oct 2026): Pantry**, issue key `PAN`, token prefix `pan_`. Final pre-build check done 26 Oct 2026 (Europe/Athens). This is the build copy: the research log, market check and competitor notes live only on the spec Page. Any open question in §12 that Kris hasn't answered is built with its ★ default.

## 1. Pitch and who it's for
A fast, keyboard-first, open-source issue tracker (MIT, non-commercial) for 1–3 person teams working with AI coding agents. First users: Kris and his wife, running their own products, moving off Linear. Agents stay outside the tool: you point one (Cursor, Claude Code, …) at an issue key and it reads and updates the issue through an MCP server.

## 1b. What makes it different (problems we solve)
1. **Trackers are built for companies; solo builders and 1–3 person teams pay in complexity.** No teams, triage, analytics, estimates or permissions: just issues, spaces and projects, views and speed.
2. **AI agents work from scattered context.** Each space has a context doc that agents read first, and the MCP server gives any agent the issue, its sub-issues, comments and space context from just an issue key.
3. **Agent work is invisible or spread across tools.** Agents comment and move status on the issue through MCP, acting as you and tagged "via MCP", so the tracker stays the source of truth.
4. **Lock-in and cost.** Free and MIT-licensed; your data lives in your own Vercel and Convex accounts; a one-click deploy of about 5 minutes that fits the free tiers for small teams (Vercel Hobby is non-commercial use only); no hosted plan.
5. **Web trackers feel slow or heavy.** A keyboard-first web app with Convex realtime and optimistic updates in v0.1, then a polished Tauri Mac app in v0.2 (phase 2).
6. **Trying a self-hosted tool takes setup.** A live demo at launch, then the Mac app's local mode: your own Pantry on your Mac, with no accounts and nothing to host.
7. **Agency work and product building in one tool.** The workspace mode (products, clients or both), picked in onboarding, sets the words and the sidebar.

## 2. Principles
- **MVP first.** v0.1 ships only what two people need to leave Linear.
- **Agents run outside the tool.** They connect over MCP and act as the person who owns the token, or as a chef: an agent with its own name, limits and token (see "Chefs" in §3).
- **Keyboard first, instant UI.** Realtime Convex queries + optimistic mutations; every core action has a shortcut.
- **One backend, thin surfaces.** All logic lives in Convex functions; web UI, Mac app and MCP are adapters over it.
- **Self-host in minutes.** Your own Convex backend + one small Vercel app.
- **Fixed stack:** Next.js App Router, Convex, Vercel, TypeScript, Tailwind, shadcn/ui on Base UI with our own design system; Tauri + React for the Mac app.

## 3. MVP features (v0.1)
- One workspace per instance with its human members; invite links tied to an email address (you copy and send the link yourself; v0.1 sends no email).
- **Spaces** (Workspace → Space → Project → Issue, decided by Kris 26 Oct 2026): a space is one of your products or one client ("Pantry", "Acme Ltd"), with a key (e.g. `PAN`), the issue counter, a **space context doc** (markdown) agents read over MCP, and the list and board views. Issue keys stay `PAN-42`.
- **Projects** inside a space: optional workstreams ("LinkedIn", "Marketing", "Launch"): a name, an optional colour, an order and an archive flag. An issue is in at most one project.
- Issues: title, markdown description, status, priority, assignee, labels, due date, sub-issues (`parentId`, one level).
- Six default statuses per workspace, one per category: Backlog (backlog), Todo (unstarted), In Progress (started), In Review (review), Done (done), Canceled (canceled). Rename, recolour and reorder only; no adding or deleting in v0.1.
- List view and board view per space, grouped by status or by project; "My issues"; simple filters (status, assignee, label, priority, project) kept in URL params and applied client-side, not saved.
- Issue detail with comments and an activity log.
- Command palette + keyboard shortcuts.
- **Personal API tokens** + a minimal **MCP server** that acts as the token's owner.
- **Workspace mode and onboarding** (brought forward by Kris, 27 Oct 2026; see "Onboarding and workspace modes" in §10b): `workspaces.mode` is `product`, `client` or `both` (product when missing). The UI calls spaces "Products" or "Clients" (sidebar, new-space dialog, settings, Home, palette), new spaces start as the mode's kind, and with both the sidebar and Home group spaces under Products and Clients and the new-space dialog asks which. A full-screen onboarding sets it up: the owner's walk-through right after setup (work type, first products or clients, invites, agent, theme and keys), a shorter one for invited members, and both again on request. MCP keeps the neutral "space".
- **Cloud setup as close to one click as possible** (§10): Deploy button → Vercel + Convex, secrets generated by the build, first sign-up becomes owner.
- Web app on Vercel (M1–M4), then the landing page and live demo for launch (M6). The Tauri Mac app (M5) moved to v0.2 (Kris, 27 Oct 2026).

### v0.2 (committed)
- **Local mode** in the Mac app (§9b), part of its v1 (Kris, 31 Dec 2026): "use it for real before you bother hosting" — one person, no sign-in, then move to a hosted Pantry when ready.

### Later versions (after v0.2)
- **Richer per-mode home views** (the mode itself shipped in v0.1, §3): for example a per-client overview for client work. The data needs nothing new: `workspaces.mode` and `spaces.kind` are there.
- **Appearance customisation, MonoCode-style** (see §9c): theme presets, neutral tint, background image, and translucency in the Mac app. The accent colour comes first, on its own (Kris, 29 Dec 2026).

### Never (cut from Linear — permanent, not planned)
- Teams and sub-teams.
- Triage inbox, SLAs and Asks.
- Insights and analytics.
- Initiatives and project updates.
- Estimates and points.
- Per-team custom workflows.
- Granular permissions and guests.
- Customer requests and support integrations.
- SAML, SCIM and audit logs.
- Time and budget tracking.

### Not in v0.1 (later)
- Public REST API (MCP is the only integration surface in v0.1; `POST /api/chef/work` is the one exception, see "Chefs").
- Docs site and changelog page (README/GitHub cover docs initially).
- Cycles (optional, off by default when they arrive), roadmaps, milestones.
- AI helpers (notes → issues, split issue, duplicate detection, "what to do today").
- Saved/custom views (table and UI arrive together in v0.2).
- Docs beyond the per-space context doc.
- Multiple workspaces per user UI.
- Mobile apps, offline mode.
- Notifications of any kind: no in-app inbox, email or push in v0.1 (macOS notifications arrive with the Mac app in v0.2).
- MCP OAuth (personal tokens only in v0.1). _Update: added in 0.1.30 at Kris's request, so Claude and ChatGPT
  connectors work; see convex/lib/oauth.ts._
- Billing or anything commercial.

### Removed by Kris (not planned; don't build)
- **GitHub PR integration of any kind:** no PR links, webhooks, branch or commit parsing, or automatic status moves. GitHub only hosts the repo, README, Releases and CI.
- **Agents running inside the tool:** no model calls, no runners, no agent processes in the app. Agents run somewhere else and use MCP. (Until 25 Dec 2026 this also ruled out agents as members, as assignees and claiming work. Kris lifted that part for chefs, below.)

### Chefs (Kris, 25 Dec 2026)
A chef is an agent with a name, a job and limits that looks after a stream of work in one or more spaces. For everyone running Pantry, but optional: off until an owner turns it on (`workspaces.chefs`, Settings → General). While it's off nothing else in the app mentions chefs, none can be assigned and no chef's token works; the chefs themselves are kept.
- **A kind of member** (`members.chef`): a mascot, a job, an owner (a person), how many issues it may hold at once, paused, retired. It can be an assignee and shows under its own name. It has its own API token (one at a time) and can't sign in to the app.
- **Works or reviews.** A working chef takes issues, does them and hands them over. A reviewing chef checks what's In Review.
- **Station** (`chefStations`), per space: the status and labels it may pick up from, a brief, and what it must always ask about. Only people change these, in the app.
- **Claiming** is one transaction: it succeeds only if the issue is in the chef's station (or assigned to it by hand), nobody else has it, the chef has room and isn't paused. Work waiting for review or for an answer doesn't count as held.
- **Runs** (`runs`): one claim is one run: its state, worker thread, branch, preview, links and a summary. Plain text and URLs the agent fills in; Pantry doesn't read GitHub. No cost or usage.
- **Decisions** (`decisions`): a question on an issue, for a person, with optional choices. The issue shows as waiting until a person answers in the app; agents can ask and withdraw, never answer. Works without chefs.
- **Merging** (Kris, 27 Dec 2026; `chefStations.merging`), per chef and space, because the risk belongs to the repo: a person merges (default), the chef merges once a person approved it, or the chef merges when it's sure and pushes a branch when it isn't. The app shows this as one choice, push to a branch or merge to main, and for merging whether it waits for approval (on by default). A reviewer always looks first. Merging approved work is a run of its own, and `hand_over { merged: true }` moves the issue to Done. The agent does it with its own git; Pantry only tells it what it may do and refuses `merged` where it may not. No GitHub integration.
- **Setup** is one command, made on the chef's page with its token in it: it saves the token on that computer (`~/.pantry`, only readable by its owner), adds the MCP server and runs the agent in a loop, with the permissions it needs to work with nobody there. Starting it again takes the token from there.
- **Starting the agent only for work** (Kris, 27 Dec 2026): between two turns the loop asks `POST /api/chef/work`, which answers "work" (start the agent) or how many seconds to sleep. It's the one exception to "no public REST API": a chef's token in, one word out, nothing to build on. The sleep is a tenth of how long nothing has changed in the chef's spaces, from 1 to 10 minutes (`askAgainIn`), because work only comes from somebody doing something. The rule is on the server, so it can change without anyone pasting a new command. The app says when a chef looks next, and notices when it doesn't. The answer and `next` in `check_in` come from one rule (`chefSteps`). An agent that was started for something and did nothing about it isn't started for the same thing again for 30 minutes, and shows in Needs you as "can't work".
- **What the agent is told** when it's started is one paragraph; its rules come from `check_in` (`convex/lib/chefRules.ts`), so they can change without anyone editing what they pasted.
- **Two calls to start:** `check_in` says what to take, `claim_issue` takes it and returns what `get_issue` and `get_space_context` would, so a chef doesn't spend two more turns on reading.
- **Running** means its agent called `check_in` (`apiTokens.checkedInAt`), never that a token exists or was used: an agent that connects but isn't allowed to call tools looks the same as one that works otherwise. A chef that has never checked in doesn't review or merge anything, so nothing waits for it. After that, its loop asking for work counts as a sign of life too; without any for 36 hours it shows as stopped in Needs you.
- **Several sessions** of one chef: a run updated in the last 45 minutes belongs to another session, and `check_in` says to leave it alone. After that the next session takes over, with the branch.
- **What it takes next** is one rule (`chefQueue`, `blockerFor`), used by `check_in`, by "Up next" on its page and by the line on the issue that says who takes it.
- **Agent review:** a reviewing chef approves or asks for changes. After a set number of rounds (default 2, per space) the issue goes to the person whatever the verdict. A person never has to wait for it.
- **Needs you:** one list per person across spaces: decisions for them, issues waiting for their review, and chefs that are stuck or have stopped. An issue in review stays there until it's done. Where a person merges there is nothing to approve: they merge and move it to Done. Where the chef may merge, "Approve and merge" lets it, the next time it wakes.
- **Stepping in:** taking over makes the issue yours, so no chef takes it again; letting chefs try again puts it back as it was before the claim. Retiring a chef puts what it was doing back in line and gives its other open issues to its owner.
- **Tools:** a person's agent never sees the chef tools over MCP, and a chef never sees the ones kept for people.
- **A chef can't** delete issues, change spaces, statuses or context docs, change its own settings, change issues in spaces it doesn't work in, or mark anything Done except work it was allowed to merge.
- The issue lists carry small copies (`issues.run`, `issues.openDecisions`, `issues.review`) so lists and boards never read the new tables.

## 4. Core screens and shortcuts
| Screen | Purpose |
|---|---|
| Sign in / accept invite | Better Auth email + password (Q2 ★; GitHub OAuth only if Kris picks Q2 b) |
| My issues | Open issues assigned to me (unstarted, started, review) |
| Space list view | Grouped by status or by project; inline edit of status/assignee/priority/project |
| Space board | Columns = statuses, optional project swimlanes; drag to move (between lanes changes the project) |
| Issue detail | Description, sub-issues, comments, activity, properties sidebar |
| Space settings | Name, key, kind (Product/Client), **context doc** editor, and the space's projects (add, rename, recolour, reorder, archive) |
| Onboarding (`/welcome`) | Full-screen steps with progress, Back, Skip and Enter to continue. Owner: work type (mode), first products or clients (renames the untouched sample, adds more, one line each for the context doc), working with others (invite links), connect your agent (token + snippets), theme and keyboard primer. Members: welcome, agent, theme and keys. Shown once per member; "Run setup again" / "Show onboarding" bring it back |
| Workspace settings | General (work type, run setup again), members, invites, products/clients, statuses (rename, recolour, reorder), labels |
| User settings | Profile, **API tokens** (create, name, revoke, last used) |
| Command palette | Jump to anything, run any action |

Shortcuts (v0.1; all remappable later):
- `Cmd/Ctrl+K` command palette · `C` new issue · `Shift+C` new sub-issue (on an issue) · `/` search/filter
- `J`/`K` move selection · `Enter` open · `Esc` back/close · `X` select (multi)
- `S` status · `A` assignee · `I` assign to me · `L` labels · `P` priority · `D` due date
- `Cmd/Ctrl+Enter` submit comment/issue · `G` then `I` my issues · `G` then `S` space (list) · `G` then `B` board · `?` shortcut help

## 5. Convex data model
Users/sessions/accounts live in the Better Auth Convex component's tables; our tables reference its user id. **Exact schema: §10b** (source of truth; this table is the summary).

| Table | Key fields | Indexes |
|---|---|---|
| `workspaces` | name, slug, createdBy (Better Auth user id), mode? (`product`\|`client`\|`both`, product when missing) | `by_slug` |
| `members` | workspaceId, userId (Better Auth user id), displayName, avatarUrl?, role: `owner`\|`member`, onboardedAt? (finished onboarding) | `by_workspace`, `by_user`, `by_workspace_and_user` |
| `invites` | workspaceId, email (lower-cased), tokenHash, createdBy (→members), expiresAt, acceptedAt?, revokedAt? | `by_token_hash`, `by_email`, `by_workspace` |
| `spaces` | workspaceId, name, key (`PAN`), nextIssueNumber, archivedAt?, kind? (`product`\|`client`, product when missing) | `by_workspace`, `by_workspace_and_key` |
| `projects` | workspaceId, spaceId, name (unique per space, ignoring case), color?, sortOrder, archivedAt? | `by_space`, `by_space_and_name` |
| `statuses` | workspaceId, name, category (`backlog`\|`unstarted`\|`started`\|`review`\|`done`\|`canceled`), order, color | `by_workspace_and_order` |
| `labels` | workspaceId, name, color | `by_workspace` |
| `issues` | workspaceId, spaceId, projectId? (→projects, same space), number, key (`PAN-42`), title, description (md), statusId, statusCategory, priority (0–4), assigneeId? (→members), creatorId (→members), labelIds[], parentId? (one level), dueDate? (`YYYY-MM-DD`), sortOrder, completedAt?, updatedAt | `by_space_and_status`, `by_space_status_and_completed`, `by_project`, `by_assignee_and_category`, `by_parent`, `by_workspace_and_key`, `by_workspace_and_updated`, `by_space_and_updated`, `by_assignee_and_updated`; search index `search_title` |
| `comments` | issueId, authorId (→members), body (md), via (`app`\|`mcp`), editedAt? | `by_issue` |
| `activity` | workspaceId, issueId, actorId? (→members), type, from?, to?, via (`app`\|`mcp`) | `by_issue`, `by_workspace` |
| `docs` | workspaceId, spaceId?, kind (`space_context` in v0.1), title, body (md), updatedBy, updatedAt | `by_space_and_kind` |
| `apiTokens` | userId, workspaceId, memberId, name, tokenPrefix (shown), tokenHash (SHA-256), lastUsedAt?, revokedAt? | `by_token_hash`, `by_user` |

Notes: created times use Convex's built-in `_creationTime`. Rows that were imported or moved also get an optional `createdAt` with the original date (PAN-86; not built yet). Issue numbers come from `spaces.nextIssueNumber` incremented inside the create mutation (Convex mutations are transactional, so no duplicates). MCP actions are attributed to the token owner with `via: "mcp"`, which the UI shows as a small "via MCP" tag. The `views` table (saved views) is added in v0.2 together with its UI.

Workspace mode and onboarding (27 Oct 2026) added only optional fields: `workspaces.mode` and `members.onboardedAt`. Rows from before read as product mode and "not onboarded yet", so existing members see onboarding once.

## 6. MCP server
**Where:** `/api/mcp`, a Next.js route handler on Vercel.
**Auth:** personal API tokens created in User settings → API tokens. Shown once; stored as SHA-256 hash + short prefix. Sent as `Authorization: Bearer <token>`. The server acts as the token's owner; comments and changes show as that user, tagged "via MCP". Revocable; `lastUsedAt` tracked.
**Internal layer (not a product surface):** the route calls Convex functions in `convex/mcp.ts` via `ConvexHttpClient`, passing the token; each function hashes and checks it before doing anything. Nobody asks about the token first, so an agent waits for one trip to the database per tool call (§10b). There is no public REST API in v0.1 (moved to later).

Tools: issue work plus organising (added 27 Oct 2026 at Kris's request: "so it can do more things, e.g. add/update projects, create spaces"). They mirror what any member can do in the app, through the same helpers.
| Tool | Does |
|---|---|
| `get_workspace` | Orientation in one call: spaces (archived flagged) with their projects, statuses in order, labels, members (`me` marked) |
| `get_issue` | One issue by key, incl. its space key, project name, sub-issues, comments |
| `get_space_context` | The space's context doc (agents call it first) |
| `list_issues` | Filters: space, project, status/category, assignee (`me`), label, priority |
| `create_issue` | New issue in a space, optionally in one of its projects |
| `create_sub_issue` | New sub-issue under a parent key |
| `add_comment` | Comment on an issue |
| `update_issue` | Change title, description, status, priority, labels, assignee, project, due date |
| `search_issues` | Find issues by key or title words (exact key first), optionally in a space / project |
| `create_space` / `update_space` | New space (key rules as in the app, starter context doc) / rename or change kind (key fixed) |
| `update_space_context` | Replace a space's context doc (markdown) |
| `create_project` / `update_project` / `archive_project` / `unarchive_project` | Workstreams in a space: create, rename/recolour, archive (its issues stay in the space with no project), restore (to the end of the list; its old issues stay project-less) |
| `create_label` | New workspace label (other tools never create labels) |
| `delete_issue` | Hard delete with sub-issues, comments and activity, as the app does; `confirm` must repeat the key (added 27 Oct 2026 at Kris's request) |
| `update_status` / `reorder_statuses` | Rename/recolour the six status definitions, or put them in a new order, as Settings → Statuses does (not one issue's status: that's `update_issue`) |

Not over MCP, on purpose: deleting spaces, comments or labels; archiving spaces (no un-archive in the app); adding or removing statuses; invites, members and API tokens. These are destructive or account-level, and a leaked token shouldn't be able to do them; agents are told to ask a person. (Deleting issues and editing status definitions were on this list until Kris asked for them, 27 Oct 2026.)

Typical use: create a token → add `/api/mcp` with the bearer token to your MCP client → tell the agent "work on PAN-42" → it calls `get_issue` + `get_space_context`, moves the issue through statuses itself with `update_issue` (nothing changes status automatically), posts notes with `add_comment`, adds follow-ups with `create_sub_issue`.

**Why Next.js and not Convex HTTP actions:**
- Vercel's `mcp-handler` v2 mounts in a Next.js route handler, serves the current stateless MCP spec (2026-07-28) and falls back to stateless Streamable HTTP for 2025-era clients; needs Node 20+ (npm README / Vercel changelog).
- Convex HTTP actions run in Convex's runtime without Node-specific APIs (Convex docs), so serving MCP there means hand-rolling JSON-RPC instead of using the maintained SDK.
- MCP authorization is OPTIONAL in the spec; HTTP servers that do implement it SHOULD follow the OAuth 2.1-based flow. v0.1 uses static bearer tokens (clients that accept custom headers); MCP OAuth later.

## 7. Auth
**Decided: Better Auth through the official `@convex-dev/better-auth` component**, email + password only in v0.1 (Q2 ★; GitHub OAuth or magic link only if Kris picks Q2 b/c). API tokens are our own table, not Better Auth sessions.
- Runs inside Convex (data in Convex), documented for Next.js and for client-only SPAs (cross-domain plugin, auth routes served from the `.convex.site` URL). The SPA mode is what a Tauri app needs, so one setup can serve web and Mac.
- Convex Auth's docs still label it **beta**. Better Auth's component is pre-1.0 (0.12.x on the Convex components page) and pins a Better Auth version, so pin both.
- Needs Convex ≥ 1.25.0, env `BETTER_AUTH_SECRET` and `SITE_URL` in Convex.
- Risk, spiked in M2 (task 2): sign-in from the Tauri app (trusted origins, cross-domain plugin); email + password avoids OAuth redirects in the webview for v0.1.

## 8. Mac app
**Can be built now (Kris, 29 Dec 2026).** v1 is this section, local mode (§9b; moved into v1 by Kris on 31 Dec 2026) and the M5 criteria (§10b), with one server or "On this Mac" open at a time. Several servers at once (below) come after it.

**Decided (Kris, 25 Oct 2026):** the same React UI ships as a **Tauri v2 macOS app** that talks directly to Convex (WebSocket client); the Vercel web app stays as the secondary surface. (Kris's benchmark: MonoCode, React + Tauri in production.) It ships in **v0.2 (phase 2)** as **M5**, unchanged in scope (Q9 answered (b) by Kris, 27 Oct 2026); v0.1 is web-only.
- Tauri's Next.js guide requires a static export (`output: 'export'`, "Tauri doesn't support server-based solutions"). So: all app screens are client components using Convex hooks in `packages/app`; `apps/web` (Next.js on Vercel: web UI + `/api/mcp`) and `apps/desktop` (Tauri shell around a static build of `packages/app`) wrap them. Full layout in §10b.
- Mac polish (all available in Tauri v2): global hotkey quick-add (global-shortcut plugin), menu bar item (tray-icon feature with a menu), native notifications (notification plugin) for assignments/status changes, optimistic updates via Convex optimistic updates so actions feel instant; true offline is not in v0.1.
- **Identifier (Kris, 31 Dec 2026):** `com.honeynjam.pantry`, with `.dev` at the end for development builds. It can't change after the first release: macOS ties the Keychain entries, permissions and data folder to it.
- **Which Macs (Kris, 31 Dec 2026):** Apple silicon only, macOS 14 or later. macOS 27 no longer runs on Intel, and the engine (§9b) is a separate program per kind of Mac.
- **Rejected alternative:** native SwiftUI with Convex's official Swift client (`convex-swift`). Rejected because it doubles UI work (React web + SwiftUI Mac), and its docs list Auth0 and Clerk as auth providers, so Better Auth wouldn't carry over easily.

### Multiple instances (approved by Kris, 26 Oct 2026)
- **Concept:** each instance (its own Vercel + Convex) is fully separate: its own accounts and data, no sync or federation. Being invited to someone else's instance means creating an account on that instance. On the web, another instance is simply another URL.
- **v0.1 (data shape only):** the Mac app connects to one server, but stores servers as a list from day one, so the v0.2 switcher needs no migration:
  `servers[]: { id (uuid), kind ("server" or "local"), url (none for "local"), name, convexUrl, convexSiteUrl, addedAt, lastUsedAt }` + `activeServerId`, in a plain JSON file via Tauri's official Store plugin (non-secret). Each server's session token goes in the **macOS Keychain**, keyed by server id. Tauri has no official Keychain plugin (its official secrets plugin, Stronghold, uses an encrypted file instead), so use the widely used `keyring` Rust crate (v4.2.0) behind two small Tauri commands (`session_get/set/delete`). Community plugins exist (`tauri-plugin-keyring`, `tauri-plugin-keyring-store`) but are unofficial.
- **v0.2: Slack-style server switcher** in the Mac app sidebar: add server (URL → `/api/instance` → sign in), per-server sign-in, `Cmd+1…9` to switch, per-server notifications and unread badges (each server keeps its own Convex client and subscriptions while the app runs).
- **Agents:** one personal token per instance, and each instance is its own MCP server entry in the agent client. Tell the agent which one to use ("use pantry-acme for ACME-12"). Example for Cursor's `mcp.json`:
  ```json
  {
    "mcpServers": {
      "pantry-home": {
        "url": "https://pantry-kris.vercel.app/api/mcp",
        "headers": { "Authorization": "Bearer ${env:PANTRY_HOME_TOKEN}" }
      },
      "pantry-acme": {
        "url": "https://tracker.acme-studio.com/api/mcp",
        "headers": { "Authorization": "Bearer ${env:PANTRY_ACME_TOKEN}" }
      }
    }
  }
  ```
  Claude Code: `claude mcp add --transport http pantry-home https://pantry-kris.vercel.app/api/mcp --header "Authorization: Bearer <home token>"`, and the same again for `pantry-acme`.

## 9. Self-hosting
- **The Mac app is a client** of a server, or of the Convex backend it runs itself in local mode (§9b). Like the browser, it keeps a copy of the last lists and issues for seven days so it opens at once (SECURITY.md).
- **Each self-hoster deploys their own Convex backend.** The supported v0.1 path is Convex Cloud through the Vercel Marketplace integration (§10). The open-source self-hosted Convex backend (Convex docs: same code as the cloud service; licence FSL Apache 2.0) should also work but isn't tested in v0.1.
- **Plus the small Vercel app**: web UI + `/api/mcp`.
- **First launch of the Mac app:** "Connect to your Pantry" (the server URL, then sign-in; details in §10) or "Use it on this Mac" (§9b).
- **Distribution:** signed + notarized DMG on GitHub Releases (Tauri docs: notarization needs a paid Apple Developer account).
- **Updates:** Tauri updater plugin with a static `latest.json` on GitHub Releases (generated by `tauri-action`); update bundles must be signed with a separate updater key — losing it means existing installs can't be updated.
- **Build from source:** clone, `tauri build` for an unsigned local build.

## 9b. Local mode: Pantry on this Mac
**Decided (Kris, 26 Oct 2026); part of the Mac app's v1 since 31 Dec 2026, on self-hosted Convex.** Framing: *use it for real before you bother hosting.* The Mac app runs Convex's open-source backend ("the engine") on your Mac, for **one person without sign-in**, and can move everything to a hosted Pantry later. No Vercel, no Convex account, no Docker. A plain SQLite database with our own code was rejected: every rule in `convex/` would exist twice. The engine, the push without Node, sign-in and MCP were each tested on their own on 31 Dec 2026, not yet inside the app. The move through owner-only functions, automatic backups and Keychain recovery aren't built or tested. Numbers and exact calls: `docs/spikes/local-mode.md`. That test replaced three parts of the first plan: Node in the app, a `LOCAL_MODE` flag, and `convex import --replace-all` with a claim code.
- **Engine:** the official `convex-local-backend`, one pinned normal release (57 MB zipped, 181 MB on disk on Apple silicon), SQLite plus a storage folder. Decided (Kris, 31 Dec 2026): it isn't in the app, but downloaded the first time someone picks "On this Mac", from a copy we sign, and checked against a pinned SHA-256. Inside the app it would make every update about 66 MB instead of 8, for everyone.
- **One engine per database:** two engines on one database hand out the same issue keys twice, without a warning. So one copy of the app, and a lock on the data folder that the engine process holds.
- **Functions without Node:** CI saves the Convex CLI's push request to a file; the app sends it to the engine over HTTP on first start and when the functions changed, then runs `migrations:run`. Convex doesn't document these calls, so the CLI and engine are pinned together and CI replays the file on every change, onto an empty database and onto one from the release before. Fallback: Node and the CLI inside the app, about 120 MB.
- **No sign-in, but never no check:** on first start the app makes one normal account with a random password, kept in the Keychain, and signs in silently. No flag may make the backend trust a caller without a session: a website open in a browser on that Mac can reach the port (Firefox and an older Edge let every page through, Safari's engine let http pages through, current Chrome didn't). The account and the workspace are made in one go right after the first push, because until there's a workspace anyone who reaches the port can claim it. The engine's admin key stays in Rust. Other programs running as the same person can read the data, and probably other accounts on that Mac too, since the engine's secret shows in the process list; the docs say so.
- **Agents:** `/api/mcp` and `/api/chef/work` are served by the engine itself, as Convex HTTP actions running the same tool code, on `127.0.0.1` and one fixed port. Tokens work as on a server, and so do chefs. Agents work while Pantry is running; closing the window keeps it running. The Claude app and ChatGPT connect from the internet and can't reach it.
- **Updates:** before a new engine or new functions touch the data, the app copies the folder with the engine stopped. If something fails, the app goes back to the old functions and data, and says so. It saves the versions next to the data and doesn't open data from a newer Pantry. From the first Mac release on, narrowing the schema needs a way for people who skip versions (`docs/MIGRATIONS.md`).
- **Backups:** the data lives on one Mac, so the app makes backups by itself and can restore one, also on a new Mac.
- **Moving to a hosted Pantry:** set up your own (§10), sign in to it in the app, press one button. Owner-only functions take the copy into an empty workspace; keys, comments, history, dates and agents' tokens stay. The copy on the Mac becomes read-only, checked by the backend, so agents can't go on writing there. Merging into a workspace with work in it, and moving back, come later if at all.
- **Not available locally:** a second person, the web app, email, OAuth connections.
- **Licence:** the engine is FSL-1.1-Apache-2.0, not MIT: its terms go in NOTICE.md and the app's About window.

## 9c. Design direction (Plane × MonoCode)
> **Superseded (Kris, 22 Dec 2026): the look is now Arc UI's** (uiarc.dev), free and Pro: quiet neutrals, one blue accent, Inter, softer radii, 32px controls. The rules are in `packages/ui/AGENTS.md` and the tokens in `packages/ui/src/styles/globals.css`; where this section or §9d says monochrome, mono keys, dense 32px rows or "Arc UI is out of scope", they win. Behaviour (Base UI, shortcuts, motion rules) is unchanged.

Kris wants the vibe of **Plane** and **MonoCode** combined, for both the landing page and the app. Observations from screenshots taken 26 Oct 2026 of plane.so, docs.plane.so, usemono.dev and the app screenshot in MonoCode's README (github.com/hardbeat920/monocode), plus fonts referenced in each site's CSS. Borrow ideas only — no logos, images, copy or brand colours from either.

| Aspect | Plane (plane.so) | MonoCode (usemono.dev) |
|---|---|---|
| Landing | Light: white page, small centred blue eyebrow, large centred headline, dark primary + outlined secondary button, then a big framed product screenshot on a photographic backdrop; a 3-tab product row, a grey customer-logo grid, a dark section further down | Black, single-screen, centred: short headline, white pill "Download for Mac" + dark pill GitHub button with star count, row of grey agent logos, "AVAILABLE FOR" platform row in small tracked caps, dimmed/blurred app text drifting behind (animated on load) |
| App | Light, dense: icon rail + left nav, centre issue view, right properties panel; small text, thin dividers, small coloured icons for state/priority/labels; keys like `CORE-166` in breadcrumbs | Dark, translucent macOS window over the wallpaper; three columns (projects / sessions / content) with split code pane and bottom terminal; small type, muted greys, coloured project dots, monospace code with syntax colour |
| Colour | Mostly neutral (black/white/grey) + blue accent on eyebrows and some buttons; colour mainly in small status/label chips | Near-monochrome black/grey; white for the primary CTA; colour only in code and small dots |
| Fonts in CSS | Inter, Satoshi, IBM Plex Mono, Source Serif Pro | Geist, Geist Mono |
| Docs | White, left nav tree, card grid, blue primary button | README on GitHub |

**What we take:** from Plane — light theme as a first-class peer, dense three-zone issue layout (nav / content / properties), small coloured state/priority/label glyphs, a framed product screenshot as the landing centrepiece. From MonoCode — dark-first Mac feel, monochrome greys and a white primary pill, mono for technical details, black centred landing hero with a white "Download for Mac" pill + GitHub pill, platform row, quiet motion. **Combined:** app follows the system theme (dark is the hero look; light uses the same tokens); landing opens like MonoCode (black hero) and then shows the product like Plane (framed screenshot + feature rows); colour lives only in status/priority/labels (monochrome, Linear-like restraint; decided by Kris 26 Oct 2026, Q6 c).

**Type options (all SIL OFL 1.1, licence files checked):**
- **A (recommended):** Geist (display) / Inter (UI) / Geist Mono — Inter is the densest-reading UI face of the three, Geist gives headings MonoCode's character, and Geist Mono is MonoCode's mono.
- **B:** Geist / Geist / Geist Mono — one family, closest to MonoCode.
- **C:** Inter / Inter / JetBrains Mono — most neutral, closest to Plane's UI.

**Mono usage:** issue keys (`PAN-42`), timestamps and metadata, shortcut keys, code and MCP config, label chips.
**Colour/tokens:** monochrome (Kris, 26 Oct 2026: Q6 answered (c), "go monochrome, like MonoCode, with the same vibe as Linear"). A neutral 12-step grey scale (pure grey) carries everything, including shadcn `--primary`: near-black with white text in light mode, near-white with dark text in dark mode (MonoCode's white pill). Primary buttons, selection, focus ring and the active nav highlight all come from the grey scale; no accent hue. Colour appears only where it carries meaning: status, priority (urgent is orange/red) and user-picked label colours; error/destructive red for errors and destructive actions, always with text or an icon. The "via MCP" tag is neutral. Dark/light from the same tokens via the `.dark` class on `<html>`; Tauri follows macOS appearance. Motion via our motion tokens (§9d); reduced motion respected.

### Appearance customisation (later, after v0.2)
**Accent colour first (Kris, 29 Dec 2026):** a personal setting, not something changed in code, because colour edits conflict on every update. Each person picks one next to Light/Dark: in the last onboarding step, the user menu and the command palette. It's saved on the device like the theme, and it's blue until someone changes it. The choices are a short list from the accents Arc ships (`packages/ui/src/arc/foundation.css`), without the ones that read as an error or as urgent; no custom hex. Status, priority and label colours stay fixed, and the landing page and docs stay blue. The rest of this section is still for later.

**What MonoCode does** (read from its source on GitHub, `src/features/settings/model/appearance.ts` and `workspaceThemes.ts`, and its `src-tauri` config and CHANGELOG, main branch as of 23 Oct 2026):
- Colour scheme dark / light / system (default dark).
- 11 workspace theme presets, each with a dark and a light variant: Default, Harbor, Moss, Ember, Orchid, Tidepool, Dune, Rosewood, Glacier, Arcade, Ink.
- A custom accent colour (any hex, default none); the text colour on the accent is picked black or white by luminance.
- A theme tint: hue 0–360 (default 240), saturation 0–100 (default 0, so neutral grey), and dark-theme lightness 0–30 (default 9).
- Glass: sidebar opacity 0.15–1 (default 0.85) and blur 1–64 (default 24), on by default except on Linux, plus a "Transparent window" switch. On macOS it uses native blur (`NSVisualEffectView`, under-window background, behind-window blending) in a transparent Tauri window.
- A chat background image with opacity 0.05–0.65 (default 0.24), shown on empty screens only or everywhere, with optional effects (dither, ASCII, halftone, scanlines, haze).
- Also: UI scale, a colour-blind / high-contrast diff palette, and theme changes that sync across open windows.

**Ours, to match:**
- **Theme presets:** a handful of named presets (a neutral default plus a few tinted ones), each a dark and a light set of values for the existing token names (`--background`, `--card`, `--foreground`, `--border`, the neutral scale). No new token names, so Tailwind's `@theme inline` mapping keeps working unchanged.
- **Accent picker** (the first version is decided above): later perhaps a custom hex too. It sets `--primary` and derives its hover and subtle variants (with `color-mix`), with automatic black/white text on the accent. Status and priority colours stay fixed so they keep their meaning.
- **Neutral tint:** hue and saturation sliders applied to the neutral scale (default 0 saturation, the near-monochrome look).
- **Background:** none (default), or your own image behind empty states and the board with an opacity slider. Mac app first; on the web, opt-in.
- **Translucency (Mac app):** Tauri v2 `windowEffects` on a transparent window (Tauri's config lists macOS materials such as `sidebar` and `underWindowBackground`, and `liquidGlass*` on macOS 26+), with sidebar opacity and blur sliders and a "Transparent window" off switch. Respect the macOS Reduce transparency setting.
- **Where it's stored:** per user, on the device first (so it works offline and in the demo), synced to a user-preferences record later.

## 9d. UI stack: shadcn/ui on Base UI + our design system
**Reversed on 22 Dec 2026, see §9c: Arc UI is the look, on Base UI behaviour. Clones and CI still build with nothing but the repo.** Originally decided (Kris, 26 Oct 2026): Arc UI is out of scope. The stack is shadcn/ui only, on **Base UI** primitives (`@base-ui/react`), with our own design system on top. No licensed components and no registry tokens, so clones and CI build with nothing but the repo. Kris wants it **not to look stock shadcn**: the design system is real M1 work (task 4), not a polish pass.
- **Setup:** shadcn CLI 4.x in monorepo mode: a `components.json` in `packages/ui` and in each app; components live in `packages/ui/src/components` and are imported from `@pantry/ui`. Base UI as the primitive library. Style: ★ `base-mira` (shadcn's compact style for dense interfaces), compared against `base-nova` in M1 task 4 before committing. Generated components are source we own and restyle, not files to keep pristine.
- **Works in Tauri:** plain React + Tailwind with no `next/*` imports; the M2 Tauri spike confirms it.
- **Tokens (single source, in `packages/ui`, shared by `apps/web`, `apps/desktop`, `apps/site`):** shadcn's semantic variables (`--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`, `--border`, `--input`, `--ring`, `--sidebar-*`, `--radius`) in OKLCH, plus ours: a 12-step neutral scale (`--gray-1…12`), `--success`, `--warning`, status-category and priority colours, `--font-display`, `--font-body`, `--font-mono`, a type scale, density (row heights) and motion tokens. In shadcn, `--primary` is the primary-action colour, here monochrome from the grey scale (Q6 c: near-black in light, near-white in dark), and `--accent` is a hover fill. Tailwind v4 `@theme inline` maps them to utilities. Dark mode uses shadcn's `.dark` class on `<html>`, set by a small theme provider in `packages/ui` (system / light / dark; no `next-themes`, so `packages/app` stays framework-free); the Mac app follows macOS appearance.

### Design system (M1 task 4)
Target: the Plane × MonoCode direction in §9c, with Linear's restraint. Dense, monochrome, small type, hairline borders, colour only in status/priority/label glyphs.
- **Type and density:** 13px UI text, 12px metadata, mono for keys (`PAN-42`), timestamps and shortcuts; list rows about 32px; tight, consistent spacing scale; small concentric radii; almost no shadows (borders and surface steps do the separating).
- **Colour:** the 12-step grey scale carries both themes (dark is the hero look; light is a first-class peer) and the monochrome primary (near-black in light, near-white in dark); fixed status and priority colours; label colours user-picked from a curated set. No accent hue (Q6 c).
- **Focus:** a visible ring for keyboard focus (`:focus-visible`) only, none on pointer focus.
- **Our own small components:** status glyph, priority glyph, label chip, issue key, keycap (on shadcn Kbd), avatar stack.
- **Review surface:** a dev-only `/design` route in `apps/web` that renders every token and component in light and dark. Kris approves the look there before M2 screens are built.

### Motion (keep Arc's feel)
Kris liked Arc's motion, so we rebuild the same feel ourselves with `motion` (`motion/react`), from its public docs only, never its source.
- **Tokens** (`packages/ui/src/lib/motion.ts`, plus matching CSS variables): springs `smooth` (~0.4s, no bounce: panels, heights, drawers, sidebar width, anything that reports state), `snappy` (~0.26s, slight bounce: presses, small indicators, icon swaps), `morph` (~0.42s, slight bounce: shared highlights via `layoutId`); tween durations instant / fast / exit / standard (0.12 / 0.16 / 0.18 / 0.24s) with enter and exit eases.
- **Rules:** animate `transform` and `opacity`; one continuous movement per state change; springs for anything the user can reverse, so it's interruptible; exits faster than entrances; presses scale to ~0.97 except elements that anchor a menu or popover; no scroll reveals or decorative loops in the app.
- **Where:** dialog, popover and menu enter/exit; the selection highlight gliding between list rows, tabs and segmented controls; sidebar fold; board card drop and list reorder; toasts.
- **Reduced motion:** every animation has a `useReducedMotion` branch that keeps the end state, focus and feedback and drops the travel.

### Command palette (keep Arc's feel, M3 task 2)
Built on shadcn's Command (cmdk inside a Base UI dialog), extended to behave like Arc's:
- **Motion:** the panel rises in on a spring; the results frame springs to the list height as the query filters; one highlight glides to the active row (`morph`) on arrow keys and hover; rows glide on small shifts and snap on long jumps.
- **Matching:** every query word must match: anywhere in the label, at a word start in the description or keywords, or as letters in order ("shpr" finds Share project). Label prefixes rank first, groups follow their best match, matched letters render in medium weight. This replaces cmdk's default filter (`shouldFilter={false}` + our ranking). Issue results come from debounced `issues.search`, with an exact key match first.
- **Keyboard and a11y:** first result active as soon as results show; Up/Down, Home/End, Enter; Esc clears the query, then closes; keycap shortcut hints per row from the shortcut registry; a polite live region announces the result count.
- **Groups:** Issues, Spaces (spaces and their projects; a project opens its space filtered to it), Navigation, Actions.

### Sidebar (keep Arc's feel, built on shadcn Sidebar)
- shadcn Sidebar as the base, collapsible to an icon rail with tooltips; a Sheet below ~640px.
- Width springs between full (~272px) and rail (~56px) through one motion value, so lists don't re-render; collapsed state saved per user on the device.
- `[` folds and unfolds the rail, registered in the shortcut registry (ignored in inputs, menus and dialogs), replacing shadcn's default `Cmd+B`.
- Contents: workspace name and user menu, search (opens the palette), My issues with a rolling count, the spaces with coloured dots and inline "New space", each expanding to its projects (a project opens the space's list or board filtered to it, `?project=<name>`), settings. The active-item highlight glides (`morph`). Draggable favourites are not in v0.1.

### Markdown editor
Descriptions, comments and space context docs are stored as markdown, because agents read and write them over MCP, so the editor must round-trip markdown. ★ **Tiptap 3** (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/markdown`) behind one `MarkdownEditor` in `packages/ui`, styled to our tokens; the same component renders read-only content.
- Supports headings, bold/italic/strike, inline code and code blocks, links, bullet/ordered lists, blockquotes; markdown shortcuts as you type.
- Round-trip fixtures (including agent-written markdown) must load and save unchanged when untouched; anything Tiptap can't represent must survive as-is rather than be dropped.
- Saves on blur and `Cmd/Ctrl+Enter`, never per keystroke: each description save writes an activity row. Comments submit with `Cmd/Ctrl+Enter`; `Esc` leaves the editor.
- Not in v0.1: mentions, slash commands, images or file uploads.

### What we use for what
| Need | shadcn (Base UI) | Ours on top |
|---|---|---|
| Command palette, shortcuts | Command, Dialog, Kbd | ranking, motion, registry hints (above) |
| Menus | Dropdown menu, Context menu | |
| Inputs | Input, Textarea, Input group, Field, Select, Combobox, Calendar / Date picker | label multi-select (Combobox + chips), `MarkdownEditor` |
| Surfaces | Dialog, Alert dialog, Sheet, Popover, Tooltip, Sonner, Resizable, Scroll area | |
| Lists/tables | Table, Badge, Avatar, Tabs, Breadcrumb, Toggle group, Empty, Skeleton | issue rows, sub-issue tree, filter bar, status/priority glyphs, label chips; board drag-and-drop on `@dnd-kit/core` |
| Issue detail | | comment thread, activity timeline, code block |
| Sidebar | Sidebar, Sheet | rail motion, `[` shortcut |
| Theme | Dropdown menu | theme provider + switcher |
| Sign-in | Login block, adapted to email + password and restyled | |
| Landing | Button, Kbd | every section hand-built (§9e) |

## 9e. Landing page
One page in `apps/site` (Next.js, monorepo, Vercel). MIT, no pricing. Every section is hand-built from `packages/ui` tokens and components (no block library), with at most one orchestrated entrance on load (§9d motion rules). Docs and changelog later (README/GitHub cover docs initially).
1. Hero: one-line pitch, "Deploy your own" (the Deploy button flow), GitHub button, "Try the live demo" link — black, centred, MonoCode-style. ("Download for Mac" joins the hero when the Mac app ships in v0.2.)
2. Product: framed app screenshot or short video — Plane-style.
3. Agents + MCP: point Cursor/Claude Code at `PAN-42`; mono code block with the MCP config; changes show as you, "via MCP".
4. Speed: keyboard-first (shortcuts, command palette), instant optimistic updates; a short "Mac app coming in v0.2" note.
5. Self-host + open source: Convex + Vercel in minutes, MIT, link to GitHub README.
6. Footer: GitHub, demo, licence.

## 9f. Live demo
**Recommendation:** a separate demo deployment Kris hosts himself — a second Vercel deployment of `apps/web` with `DEMO_MODE=1` on its own Convex project (never touches real data).
- Sign-in: Better Auth's anonymous plugin → each visitor gets a throwaway user and a member row in one shared, seeded demo workspace; no account needed. The invite-only sign-up hook lets anonymous users through only when `DEMO_MODE=1`.
- Writes allowed; a Convex cron restores the seed data hourly; banner "Demo — resets every hour".
- Rate limits via the `@convex-dev/rate-limiter` component (e.g. writes per user per minute) + caps on issues/comments.
- Disabled in demo (server-side, when `DEMO_MODE=1`): MCP, API tokens, invites. (v0.1 has no file uploads.)
- **Convex free plan limits** (convex.dev/pricing, checked 26 Oct 2026): per month 1M function calls, 0.5 GB DB storage, 1 GB DB I/O, 1 GB file storage, 1 GB egress, 20 GB-hours action compute; 1,000 concurrent sessions, 16 concurrent queries. Realtime queries re-run on every write, so a traffic spike could use up the function-call allowance → watch usage, pause the demo or move to pay-as-you-go Starter if needed.

## 10. v0.1 cloud setup
Goal: a fresh instance in **about 5 minutes, under 10** including creating Vercel and Convex accounts. One Deploy button, one Vercel form, then sign up in your own app. Checked against Vercel and Convex docs on 26 Oct 2026.

**What the Deploy button does** (Vercel Deploy Button docs; Convex's own template uses the same pattern):
- The README button is a `vercel.com/new/clone?repository-url=…` link. Vercel **clones the repo into the user's GitHub account** (a copy, not a GitHub fork) and creates a Vercel project.
- The link adds the Convex Marketplace integration as a product (`integrationSlug: convex`, `productSlug: convex`; Convex's template passes it in a `products=` param, Vercel's docs document the same shape under `stores=`). This **provisions a new Convex project** (Marketplace projects sit in their own Convex team, billed through Vercel) and **syncs `CONVEX_DEPLOY_KEY`** into the Vercel project for Production and Preview. The integration needs Production + Preview enabled and an empty "Custom Prefix" (Vercel Marketplace Convex page).
- `vercel.json` sets the build command, so nothing is typed by hand. Convex's template uses `npx convex deploy --cmd 'npm run build'`; ours wraps it in `scripts/vercel-build.sh`.

**What `scripts/vercel-build.sh` does on every build:**
1. If the Convex deployment has no `BETTER_AUTH_SECRET`, generate one (`openssl rand -base64 32`) and set it with `npx convex env set`. It's never shown, never stored in Vercel, and survives redeploys.
2. Set Convex `SITE_URL` to `https://$VERCEL_PROJECT_PRODUCTION_URL` (a Vercel system variable available at build time: the shortest custom domain, else the `vercel.app` domain), so adding a custom domain fixes itself on the next deploy.
3. `npx convex deploy --cmd-url-env-var-name NEXT_PUBLIC_CONVEX_URL --cmd '<NEXT_PUBLIC_CONVEX_SITE_URL from the address convex deploy passes, NEXT_PUBLIC_SITE_URL; build apps/web>'`. Per Convex's CLI help, deploy runs `--cmd` with the deployment URL set, typechecks, pushes functions, schema and indexes, and stops at the first failure.
- **To verify in M1:** that the Marketplace-synced deploy key has the `deployment:env:view` and `deployment:env:write` actions (Convex's [Role Actions](https://docs.convex.dev/team-management/role-actions) list them separately from `deployment:deploy`; checked 26 Oct 09:58, still not documented for Marketplace keys), so it may run `convex env get/set`. Convex's Deploy Keys page (checked 26 Oct 08:05) says dashboard-made keys pick their actions, `deployment:deploy` for CI and separate permissions for reading/writing environment variables; it doesn't say which actions the Marketplace key gets. Fallback: the first-run screen shows a one-line `npx convex env set BETTER_AUTH_SECRET …` with a generated value.
- **Also to verify in M1:** the monorepo build from the clone. Default (§10b): Root Directory `apps/web` with `apps/web/vercel.json`, as in Convex's own Turborepo template. **Checked 26 Oct 08:05:** the Deploy Button docs list only `repository-url`, `project-name`, `repository-name` and `stores` (plus env params); there is no Root Directory parameter, and a subdirectory in `repository-url` clones only that folder, which would drop `packages/*`. So the button cannot set Root Directory. **Corrected 27 Oct:** it can. The Deploy Button "Build Settings" docs page lists `root-directory` (with `build-command`, `install-command`, `output-directory`, `ignore-command`), so the README button passes `root-directory=apps%2Fweb`; the steps below stay as the fallback. M1 tries, in order: (1) the README tells the user to set Root Directory to `apps/web` in the clone form (one field, shown in a screenshot); (2) if that field isn't offered, a root-level `vercel.json` that installs with pnpm and builds `apps/web` via the wrapper script. Pick whichever passes the fresh-account test; don't fork the repo into a `deploy/` template.

**What the user still does:** create or sign in to Vercel (with GitHub) and accept the Convex integration. No secrets to type in v0.1: no email provider, no OAuth app (GitHub OAuth would need a GitHub OAuth app's id + secret, only if Kris picks Q2 b).

**First run:**
1. Open the new `*.vercel.app` URL → a setup screen (only while the instance has no members) → the **first sign-up becomes workspace owner**; default statuses and a sample space (`PAN`, no projects) are created.
2. **Onboarding** follows at once: what you work on (products, clients or both), your first products or clients (the untouched sample can be renamed, name and key), whether you work with others (invite links to copy and send yourself; no email sending in v0.1), connecting your agent (a token and the Claude Code / Cursor snippet), then theme and the keys to know. Every step but the first can be skipped; finishing lands in your first space.
3. After that, sign-up is invite-only. Invited members get a short onboarding on first sign-in (welcome, agent, theme and keys). Everything in onboarding is also in Settings: Members, API tokens, General.

**Mac app:** on first launch it asks for the server URL (the web app URL), or starts on this Mac without one (§9b). It reads `GET /api/instance` (`{ name, convexUrl, convexSiteUrl, serverVersion, minAppVersion, needsSecret, build }`), then shows sign-in. Better Auth needs the Tauri webview's origin trusted (cross-domain plugin; spike in M2). If the server is older than the app supports, the app says "update your server" with a link to the docs.

**Updates and redeploys (self-hosters):**
- Every push to the user's copy redeploys web + Convex functions together (Convex Vercel guide). A Vercel rollback to an older deployment doesn't rerun the build, so Convex keeps the newer functions: keep schema and function changes backward compatible (widen first, narrow later), or roll back by reverting the commit.
- Pulling upstream: since the clone isn't a GitHub fork, GitHub's "Sync fork" isn't available. The repo ships a `sync-upstream` GitHub Action (manual or daily) that opens a PR in the user's own repo from the latest Pantry release tag; merging it redeploys. (This is repo maintenance for self-hosters, not a product GitHub integration.) Users who prefer can fork first and import the fork into Vercel instead.
- The Mac app updates itself from Pantry's GitHub Releases (Tauri updater), independent of the server.

**What costs nothing** (personal, small team):
- **Vercel Hobby** (free; non-commercial personal use only, per Vercel's Hobby docs): per month 1M function invocations, 4 active-CPU hours, 360 GB-hrs provisioned memory, 100 GB fast data transfer, 1M CDN requests; 1-hour runtime logs; can't connect repos owned by a GitHub organization.
- **Convex free plan** (convex.dev/pricing): per month 1M function calls, 0.5 GB DB storage, 1 GB DB I/O, 1 GB file storage, 1 GB egress, 20 GB-hours action compute.
- Two people plus a few agents should stay well inside both. Note for Kris: if your products are commercial, check whether running your own tracker on Hobby counts as commercial use under Vercel's fair-use rules.

**Troubleshooting checklist:**
- Build says no deploy key → the integration isn't connected for Production + Preview, or a "Custom Prefix" was set.
- App is blank or "no address provided to ConvexReactClient" → `NEXT_PUBLIC_CONVEX_URL` wasn't injected; the build command isn't the wrapper script.
- Sign-in fails with an origin or URL error → Convex `SITE_URL` doesn't match the URL you opened; redeploy after adding a domain, or open the production URL rather than a preview URL.
- "Missing BETTER_AUTH_SECRET" on the setup screen → the deploy key couldn't set env; run the shown one-liner.
- Vercel can't connect the repo → Hobby can't use repos owned by a GitHub org; clone to a personal account.
- Mac app "not a Pantry server" → use the web app's https URL, not the `.convex.cloud` URL; check `/api/instance` in a browser.
- MCP 401 → token revoked or the client isn't sending the `Authorization` header.
- Hit a free-plan limit → Convex dashboard usage page; a runaway agent loop is the usual cause (revoke its token).

## 10b. Build plan for Claude Code (v0.1)
Everything below is meant to be pasted to Claude Code as-is. Checked against npm, Convex, Better Auth, mcp-handler, Claude Code and Cursor docs on 26 Oct 2026. Where this section and §5/§6 differ in detail, **this section wins** (§5/§6 are the summaries).

### Pinned versions (npm, re-checked 26 Oct 2026 15:30 Europe/Athens)
| Package | Pin | Why |
|---|---|---|
| `convex` | `^1.48.0` | current |
| `@convex-dev/better-auth` | `0.12.6` (exact) | pre-1.0 |
| `better-auth` | `~1.6.33` | the component's peer range is `>=1.6.11 <1.7.0`; npm `latest` is already 1.7.13, so a plain install would break it |
| `next` / `react` | `16.4.x` / `19.x` | current |
| `mcp-handler` + `@modelcontextprotocol/server` + `zod` | `^2.3.0` + `^2` + `^4.2` | mcp-handler 2.x requires SDK v2, zod ≥ 4.2 and Node 20+; tool `inputSchema` is a full `z.object(...)` |
| `tailwindcss` | `^4.3` | `@theme inline` token mapping (§9d) |
| `turbo` | `^2.11` | monorepo tasks |
| `vitest` + `convex-test` + `@edge-runtime/vm` | `^5` + `0.0.65` (exact) + `^5` | Convex function tests (vitest 5 needs Node ≥ 22.12; convex-test peers on `convex ^1.43`) |
| `@tauri-apps/cli` + `@tauri-apps/api` | `^2.12` | M5 only (M2 spike may use them on its branch) |
| `@tauri-apps/plugin-store` + Rust `keyring` crate | `^2.5` + `4.2` | M5: `servers[]` file + Keychain sessions (§8) |
| `tinykeys` | `^4.0.1` | M3 shortcuts: key sequences (`"g i"`), `$mod` = Cmd on Mac / Ctrl elsewhere, ignores keys typed in inputs by default |
| `@dnd-kit/core` | `^6.3.1` | M2 board drag; `@dnd-kit/react` is still 0.5.x (pre-1.0), so skip it |
| `shadcn` (CLI, dev) + `@base-ui/react` | `^4.22` + `^1.9` | UI stack (§9d); checked 26 Oct 2026 |
| shadcn's base deps | as the CLI adds them (`class-variance-authority` 0.7, `tailwind-merge` ^3.7, `clsx`, `tw-animate-css` ^1.4, `lucide-react`) | M1 task 4 |
| `cmdk` | `^1.1` | shadcn Command (M3 palette); it pulls a few Radix packages transitively, which is fine |
| `sonner` | `^2` | toasts |
| `motion` | `^14.6` | motion tokens (§9d) |
| `@tiptap/react` + `@tiptap/pm` + `@tiptap/starter-kit` + `@tiptap/markdown` | `^3.32`, all the same version | `MarkdownEditor` (M2) |
Node 24 LTS, pnpm workspaces. Pin pnpm with `packageManager` in the root `package.json` and check in M1 that Vercel's install uses it (npm latest pnpm is 12.15.0; use the newest major Vercel documents support for).

### Monorepo layout
Same shape as Convex's own Turborepo template (`packages/backend` holds `convex/`; `apps/web/vercel.json` runs `convex deploy` from there).
```
pantry/
  apps/web/          Next.js App Router on Vercel. Thin: renders packages/app screens; routes /api/auth/[...all], /api/mcp, /api/instance; vercel.json
  apps/desktop/      Tauri v2 shell around a static build of packages/app (M5)
  apps/site/         one-page landing site (M6)
  packages/backend/  convex/: schema.ts, convex.config.ts, auth.config.ts, auth.ts, http.ts, and all business logic
  packages/app/      client-only React screens, hooks, command palette, shortcuts. No next/* imports (must build for Tauri)
  packages/ui/       design tokens, Tailwind theme, shadcn components on Base UI (restyled), motion tokens, MarkdownEditor, /design showcase parts
  packages/mcp/      MCP tool definitions (zod schemas + handlers that call Convex). Used by apps/web now, and by the engine in local mode (§9b)
  scripts/vercel-build.sh
  AGENTS.md  CLAUDE.md  README.md  LICENSE (MIT)  .env.example
```
- **Vercel:** Root Directory `apps/web`; `apps/web/vercel.json` → `"buildCommand": "bash ../../scripts/vercel-build.sh"`. The script sets the two Convex env vars (§10), then from `packages/backend` runs `npx convex deploy --cmd 'cd ../../apps/web && pnpm turbo run build' --cmd-url-env-var-name NEXT_PUBLIC_CONVEX_URL` (the template's own command, wrapped).
- **Root Directory is an M1 check** (the button sets it with `root-directory=apps%2Fweb`; verify on the fresh-account run): see §10 for the two ordered routes.

### Schema (`packages/backend/convex/schema.ts`)
Index names follow Convex's `by_a_and_b` convention. The block below is the **target** schema. The Spaces release ships a transitional version that also accepts M2 rows (an M2 `projects` shape, optional `issues.spaceId`, the `project_context` doc), migrates them on deploy, and narrows back in a later release: see `docs/MIGRATIONS.md`.
```ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const via = v.union(v.literal("app"), v.literal("mcp"));
const category = v.union(
  v.literal("backlog"), v.literal("unstarted"), v.literal("started"),
  v.literal("review"), v.literal("done"), v.literal("canceled"),
);
// 0 none, 1 urgent, 2 high, 3 medium, 4 low (Linear's order)
const priority = v.union(v.literal(0), v.literal(1), v.literal(2), v.literal(3), v.literal(4));
const spaceKind = v.union(v.literal("product"), v.literal("client"));

export default defineSchema({
  workspaces: defineTable({
    name: v.string(),
    slug: v.string(),
    createdBy: v.string(),
    // product | client | both; missing = product (rows from before onboarding)
    mode: v.optional(v.union(v.literal("product"), v.literal("client"), v.literal("both"))),
  }).index("by_slug", ["slug"]),

  members: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.string(), // Better Auth user id (lives in the component, so a string)
    displayName: v.string(),
    avatarUrl: v.optional(v.string()),
    role: v.union(v.literal("owner"), v.literal("member")),
    onboardedAt: v.optional(v.number()), // set when the member finishes (or skips) onboarding
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_user", ["userId"])
    .index("by_workspace_and_user", ["workspaceId", "userId"]),

  invites: defineTable({
    workspaceId: v.id("workspaces"),
    email: v.string(), // lower-cased
    tokenHash: v.string(),
    createdBy: v.id("members"),
    expiresAt: v.number(),
    acceptedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
  })
    .index("by_token_hash", ["tokenHash"])
    .index("by_email", ["email"])
    .index("by_workspace", ["workspaceId"]),

  // A product or a client (spec §5): owns the issue key, the counter, the context doc and the views.
  spaces: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    key: v.string(), // ^[A-Z][A-Z0-9]{1,9}$, fixed after creation in v0.1
    nextIssueNumber: v.number(),
    archivedAt: v.optional(v.number()),
    kind: v.optional(spaceKind), // "product" when missing
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_and_key", ["workspaceId", "key"]),

  // An optional workstream inside a space ("LinkedIn", "Launch"). An issue is in at most one.
  projects: defineTable({
    workspaceId: v.id("workspaces"),
    spaceId: v.id("spaces"),
    name: v.string(), // unique per space among active projects, ignoring case
    color: v.optional(v.string()),
    sortOrder: v.number(),
    archivedAt: v.optional(v.number()),
  })
    .index("by_space", ["spaceId"])
    .index("by_space_and_name", ["spaceId", "name"]),

  statuses: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    category, // fixed after creation; name, colour and order are editable
    order: v.number(),
    color: v.string(),
  }).index("by_workspace_and_order", ["workspaceId", "order"]),

  labels: defineTable({ workspaceId: v.id("workspaces"), name: v.string(), color: v.string() })
    .index("by_workspace", ["workspaceId"]),

  issues: defineTable({
    workspaceId: v.id("workspaces"),
    spaceId: v.id("spaces"),
    projectId: v.optional(v.id("projects")), // must be in the issue's space
    number: v.number(),
    key: v.string(), // "PAN-42"
    title: v.string(),
    description: v.string(), // markdown, "" when empty
    statusId: v.id("statuses"),
    statusCategory: category, // copied from the status for fast category filters
    priority,
    assigneeId: v.optional(v.id("members")),
    creatorId: v.id("members"),
    labelIds: v.array(v.id("labels")),
    parentId: v.optional(v.id("issues")), // one level only
    dueDate: v.optional(v.string()), // "YYYY-MM-DD"
    sortOrder: v.number(), // fractional: new = midpoint of neighbours
    completedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_space_and_status", ["spaceId", "statusId", "sortOrder"])
    .index("by_space_status_and_completed", ["spaceId", "statusId", "completedAt"]) // recent done, unread old
    .index("by_project", ["projectId"])
    .index("by_assignee_and_category", ["assigneeId", "statusCategory"])
    .index("by_parent", ["parentId"])
    .index("by_workspace_and_key", ["workspaceId", "key"])
    .index("by_workspace_and_updated", ["workspaceId", "updatedAt"])
    .index("by_space_and_updated", ["spaceId", "updatedAt"]) // MCP list_issues by space
    .index("by_assignee_and_updated", ["assigneeId", "updatedAt"]) // MCP list_issues by assignee
    .searchIndex("search_title", { searchField: "title", filterFields: ["workspaceId", "spaceId", "projectId"] }),

  comments: defineTable({
    issueId: v.id("issues"),
    authorId: v.id("members"),
    body: v.string(),
    via,
    editedAt: v.optional(v.number()),
  }).index("by_issue", ["issueId"]),

  activity: defineTable({
    workspaceId: v.id("workspaces"),
    issueId: v.id("issues"),
    actorId: v.optional(v.id("members")),
    type: v.union(
      v.literal("created"), v.literal("status_changed"), v.literal("priority_changed"),
      v.literal("assigned"), v.literal("labels_changed"), v.literal("commented"),
      v.literal("title_changed"), v.literal("description_changed"), v.literal("parent_changed"),
      v.literal("due_date_changed"), v.literal("project_changed"),
    ),
    from: v.optional(v.string()),
    to: v.optional(v.string()),
    via,
  })
    .index("by_issue", ["issueId"])
    .index("by_workspace", ["workspaceId"]),

  docs: defineTable({
    workspaceId: v.id("workspaces"),
    spaceId: v.optional(v.id("spaces")),
    kind: v.literal("space_context"), // widen to "doc" later
    title: v.string(),
    body: v.string(),
    updatedBy: v.id("members"),
    updatedAt: v.number(),
  }).index("by_space_and_kind", ["spaceId", "kind"]),

  apiTokens: defineTable({
    userId: v.string(),
    workspaceId: v.id("workspaces"),
    memberId: v.id("members"),
    name: v.string(),
    tokenPrefix: v.string(), // first 8 chars, e.g. "pan_x7Kq", shown in the UI
    tokenHash: v.string(), // SHA-256 hex
    lastUsedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
  })
    .index("by_token_hash", ["tokenHash"])
    .index("by_user", ["userId"]),
});
```
§5 mirrors this schema exactly. Issue keys are unique per workspace; `views` arrives in v0.2 with its UI (adding a table later needs no migration).

### Server rules Claude Code must follow
- **Every public function** starts with `const me = await requireMember(ctx)` (helper in `convex/lib/auth.ts`: Better Auth user → `members` row, throws if missing). MCP functions use `requireToken(ctx, token, resource)` instead, and `requireTokenToWrite` when they write.
- **Invite-only sign-up, enforced on the server:** in Better Auth's `databaseHooks.user.create.before`, throw `APIError` unless the instance has no members yet (setup) or a pending, unexpired invite exists for that email. Accepting the invite link creates the `members` row.
- **One place for the name:** product name, default issue key and token prefix live only in `packages/backend/convex/lib/brand.ts`: `{ name: "Pantry", defaultKey: "PAN", tokenPrefix: "pan_" }`, imported by the app, MCP tool descriptions, `/api/instance` and seed data. Nothing else hard-codes them in code; the README, Deploy button URL and Tauri `productName`/`identifier` are the only hand-edited places, so a later rename stays a one-file change plus those.
- **Secrets:** API and invite tokens are random 32 bytes, base64url, prefixed with `brand.tokenPrefix` (`pan_`) / `inv_`. Generate them in a Convex action (queries and mutations run deterministically, so randomness belongs in actions), store only the SHA-256 hash via an internal mutation, return the plain token once. Hashing uses `crypto.subtle`, which Convex's default runtime supports.
- **Writes:** every mutation that changes an issue writes `updatedAt` and one `activity` row; `via` is `"mcp"` when called through `packages/mcp`.
- **Issue numbers:** read and bump `spaces.nextIssueNumber` inside the create mutation.
- **One status-change helper:** `issues.move` and MCP `update_issue { status }` share it: sets `statusId` and `statusCategory`, sets or clears `completedAt`, puts the issue at the top of the new column (unless `beforeId`/`afterId` say otherwise) and writes one `status_changed` row. `issues.update` never changes status.
- **Sub-issues inherit the parent's space and project:** `issues.create` with `parentId` takes `spaceId` and `projectId` from the parent (reject a different `spaceId` or `projectId`), and `create_sub_issue` over MCP goes through the same helper. A new parent brings its project along; changing a parent's project moves its sub-issues; a sub-issue can't take a project of its own. Test it for both paths (a common bug in other trackers).
- **Projects belong to one space:** an issue's `projectId` must be an active project of the issue's space (reject anything else). Archiving a project leaves its issues in the space with no project (each an issue write: `updatedAt` and one `project_changed` row). Project names are unique per space among active projects, ignoring case, because MCP finds them by name.
- **Sub-issues stay one level, no loops:** one shared helper used by `issues.create`, `issues.update` (setting or changing `parentId`) and MCP `create_sub_issue` rejects a `parentId` that is the issue itself, a parent that already has a parent, or a new parent for an issue that already has sub-issues. Test each case (another common bug).
- **Agent writes stay in the token owner's workspace:** every MCP function resolves space, project, issue, status, label and assignee inside `token.workspaceId` only, and returns "not found" (never another workspace's data) otherwise. Add one cross-workspace test per tool, even though v0.1 has one workspace per instance.
- **Env vars:** declare them in `convex/convex.config.ts` (`defineApp({ env: { … } })`, Convex validates declared vars at deploy time and generates a typed `env` import). Declare `SITE_URL` and `BETTER_AUTH_SECRET` as `v.optional(v.string())` in v0.1, not required: a required var that the deploy key can't set would fail `convex deploy` and the user would never reach the setup screen with its fallback one-liner. `auth.ts` throws a clear "Missing BETTER_AUTH_SECRET, see setup screen" error at runtime instead, and `/api/instance` reports `{ needsSecret: true }` so the setup screen can show the fix.

### App functions for M2–M3 (`packages/backend/convex/`)
The UI's whole backend surface; Claude Code builds exactly these (plus `setup.ts` from M1). Every public one calls `requireMember` first. Args are Convex validators; names are `file.function`.

| Function | Kind | Args → returns |
|---|---|---|
| `workspace.current` | query | `{}` → workspace, my member row, statuses (by `order`), labels, members, active spaces, and their active projects (by `sortOrder`) |
| `spaces.create` / `spaces.update` / `spaces.archive` | mutation | `{ name, key, kind?, avatar? }` / `{ spaceId, name?, kind?, key? }` / `{ spaceId }`. Key is unique per workspace (archived spaces included) and can change only while the space has never had an issue (`KEY_FIXED` after); `kind` defaults to the workspace mode's (client for `client`, else product); creates the space's context doc |
| `workspace.setMode` | mutation | owner only. `{ mode: "product" \| "client" \| "both" }`; existing spaces keep their kind |
| `onboarding.state` | query | `{}` → `{ isOwner, mode, onboardedAt, sample }`; `sample` is setup's space while untouched (still named and keyed as setup made it, no issue ever, no project, template context doc), owner only. Read on `/welcome` only; the shell reads `me.onboardedAt` from `workspace.current` |
| `onboarding.describeSpace` | mutation | `{ spaceId, summary }` (one line, ≤ 300 chars) → `{ written }`: fills the context doc's "What this space is" placeholder; a doc someone already wrote is left alone |
| `onboarding.complete` | mutation | `{}`: sets my `onboardedAt` (finish or skip; again on a re-run, creating nothing) |
| `projects.create` / `projects.update` / `projects.archive` / `projects.reorder` | mutation | `{ spaceId, name, color? }` / `{ projectId, name?, color?: string \| null }` / `{ projectId }` (its issues keep their space, with no project) / `{ spaceId, projectIds: Id[] }` |
| `labels.create` / `labels.update` / `labels.remove` | mutation | `{ name, color }` / `{ labelId, name?, color? }` / `{ labelId }` (also pulls it from issues' `labelIds`) |
| `statuses.update` / `statuses.reorder` | mutation | `{ statusId, name?, color? }` / `{ statusIds: Id[] }`. No create/delete in v0.1: the six defaults cover it |
| `issues.listBySpace` | query | `{ spaceId, projectId?, includeDone?: boolean }` → issues without `description` ordered by status then `sortOrder` (only that project's with `projectId`); done/canceled only from the last 14 days unless `includeDone`, read through `by_space_status_and_completed` so older ones aren't read |
| `issues.listMine` | query | `{}` → my issues (without `description`) in categories `unstarted`, `started`, `review` |
| `issues.get` | query | `{ key }` → issue, its space and project, sub-issues (without `description`), comments, last 100 activity rows |
| `issues.search` | query | `{ text, spaceId?, projectId? }` → up to 20 matches from `search_title`; an exact key match (`PAN-42`) comes first |
| `issues.create` | mutation | `{ spaceId, projectId?: Id \| null, title, description?, statusId?, priority?, assigneeId?, labelIds?, parentId?, dueDate? }` → `{ issueId, key }` |
| `issues.update` | mutation | `{ issueId, title?, description?, priority?, assigneeId?: Id \| null, labelIds?, dueDate?: string \| null, parentId?: Id \| null, projectId?: Id \| null }`; one activity row per changed field (`project_changed` for the project); parent and project changes go through the sub-issue helper; never changes status |
| `issues.move` | mutation | `{ issueId, statusId, beforeId?, afterId? }`: the board/list drag and the status change in one; sets `statusCategory`, sets or clears `completedAt` |
| `issues.remove` | mutation | `{ issueId }`: hard delete with its comments, activity and sub-issues, after a confirm dialog (no trash in v0.1) |
| `comments.add` / `comments.edit` / `comments.remove` | mutation | `{ issueId, body }` / `{ commentId, body }` / `{ commentId }`; only the author can edit or remove |
| `docs.getContext` / `docs.saveContext` | query / mutation | `{ spaceId }` / `{ spaceId, body }`: one context doc per space, created with the space |
| `invites.create` / `invites.revoke` / `invites.list` | action / mutation / query | owner only. `create` takes `{ email }`, returns the link once (7-day expiry) |
| `invites.accept` | mutation | `{ token }`, called right after sign-up: checks hash, email and expiry, creates the `members` row |
| `tokens.create` / `tokens.revoke` / `tokens.list` | action / mutation / query | `{ name }` returns the token once / `{ tokenId }` / mine only, prefix + `lastUsedAt` (M4) |

MCP tools (below) reuse the same internal helpers through `convex/mcp.ts`, so app and agent writes follow identical rules.

**Ordering (`sortOrder`):** new issues go to the top of their status (`min - 1`); a move between two issues takes the midpoint. When the gap between neighbours drops below `1e-9`, the mutation renumbers that status column to 1, 2, 3… in the same transaction. Fractional-index strings aren't needed at this size.

### MCP tools (`packages/mcp`)
Route: `apps/web/app/api/mcp/route.ts` = `withMcpAuth(createMcpHandler(registerTools), verifyToken, { required: true })`, exported as GET and POST. Tools read the raw token from `ctx.http?.authInfo` and pass it to their Convex function, which checks it, because these functions are public. When the token is checked depends on the request, so that an agent waits for one trip to Convex:

- **One `tools/call`** (`packages/mcp/src/call.ts`): nothing is asked first. The tool's own function checks the token before anything else: it exists, isn't revoked or expired, its connection isn't revoked, and it was made for this server's address (`resource`, sent along with every call). `INVALID_TOKEN` becomes a 401 with the same `www-authenticate` header as everywhere, and nothing was written. The route holds the answer until Convex has accepted the token. If the tool never got that far (bad arguments, an unknown tool), the route asks `mcp.verifyToken` before it answers. `check_in` sends its two calls at the same time.
- **Everything else** (`initialize`, `tools/list`, a batch, GET, a body without a `content-length` or over 1 MB): `verifyToken` hashes the bearer token and asks `mcp.verifyToken` first; it returns `AuthInfo` with the member and workspace in `extra`, or `undefined` (→ 401).
- **Convex can't be reached:** a tool answers with an error and everything else with a 503, never a 401, or the agent would throw away a good sign-in.
- **Expiry:** Convex can repeat a cached answer for some seconds after a token expired, so a read also returns `expiresAt` and the route looks at its own clock.
- **`lastUsedAt`** is written when the stored value is over 10 minutes old, and nobody waits for it: a tool that writes does it in the same transaction, for the rest the route does it after the answer (`mcp.touchToken`).
- **Not remembered:** that a token was good a moment ago. A revoked token stops working on the next call.
- **Writes don't queue** behind other agents' writes (`skipQueue`). New issues in one space all need its next number; Convex retries those that collide, and the adapter tries a few times more.
- **Versions:** a web app and Convex functions of different versions can meet for a moment during an update. `resource` is optional, and when functions fail on it the route asks about the token first and runs the tool without it.

All inputs are `z.object`. Issue keys match `^[A-Z][A-Z0-9]{1,9}-\d+$` (lower case is upper-cased first). Spaces are given by key (`PAN`); status, label, assignee and project are given **by name**, case-insensitive; `assignee` also takes `"me"` or `"none"`, and `project` takes `"none"`. Priority is a name (`none`, `urgent`, `high`, `medium`, `low`) or 0–4, and results show the name. The resolution itself runs in `convex/mcp.ts`, inside the token's workspace; `packages/mcp` turns a refusal into `isError: true` with its message. On bad input a tool returns `isError: true` with a message that lists the valid values (for example the workspace's status names, or the space's project names), so the agent can retry. Tool descriptions tell the agent to call `get_workspace` (organising) or `get_space_context` (issue work) first. Colours are palette names only (`gray`, `red`, `orange`, `yellow`, `lime`, `green`, `teal`, `blue`, `indigo`, `violet`, `pink`), the same list the app offers. The by-name lookups live in `convex/lib/spaces.ts` (`resolveSpaceByKey`, `resolveProjectByName`).

| Tool | Input | Returns |
|---|---|---|
| `get_issue` | `{ key }` | key, title, description, space key, project name, status name and category, priority, assignee, labels, parent key, dueDate, creator, created/updated/completed times, sub-issues (key, title, status), last 50 comments (author, body, via, time), url |
| `get_space_context` | `{ space }` (space key) | space name, key and kind, its active project names, context doc markdown, updatedAt, updatedBy |
| `list_issues` | `{ space? (key), project? (name, case-insensitive, or "none"; needs `space`), status?, category?, assignee?, label?, priority?, limit? = 50 (max 100) }` | rows of key, title, space, project, status, category, priority, assignee, labels, parent, dueDate, updatedAt, url; newest first |
| `create_issue` | `{ space (key, required), project? (name), title (1–200), description?, status?, priority? = 0, assignee?, labels?: string[], dueDate? }` | key, space, project, url. An unknown project is an error listing the space's project names. Default status: the first `unstarted` status. Unknown labels are an error; labels are never auto-created |
| `create_sub_issue` | `{ parent, title, description?, priority?, assignee? }` | key, parent, space, project, url. Takes the parent's space and project. Error if the parent is itself a sub-issue |
| `add_comment` | `{ key, body (1–20,000 chars, markdown) }` | key, comment id, comment url |
| `update_issue` | `{ key, title?, description? (markdown), status?, priority?, assignee?, addLabels?, removeLabels?, project? (name or "none"), dueDate? (YYYY-MM-DD or null) }` (at least one) | the updated issue summary. One activity row per changed field; status goes through the move helper; a sub-issue keeps its parent's project. A bad project name lists the valid ones for the issue's space |
| `get_workspace` | `{}` | workspace name, you, spaces (key, name, kind, archived, projects {name, color}, url), statuses (name, category, in order), labels (name, color), members (name, role, me) |
| `search_issues` | `{ query, space?, project? (needs space) }` | up to 20 rows like `list_issues`; an exact key first, then title matches (`issues.search`) |
| `create_space` | `{ name, key (2–10, letter first, upper-cased), kind? = product }` | key, name, kind, url. Key unique per workspace, archived spaces included; creates the starter context doc |
| `update_space` | `{ space, name?, kind? }` (at least one) | key, name, kind, url. The key never changes |
| `update_space_context` | `{ space, body (markdown, ≤ 100,000) }` | space, updatedAt, updatedBy. Replaces the whole doc |
| `create_project` | `{ space, name (≤ 60, unique in the space), color? }` | space, name, color. Without a colour: the app's rotation (palette minus gray) |
| `update_project` | `{ space, project (name), name?, color? (or null) }` (at least one) | space, name, color |
| `archive_project` | `{ space, project }` | space, project, archived, issuesMoved. Its issues (sub-issues too) stay in the space with no project, one `project_changed` row each via MCP. Reversible with `unarchive_project` (the issues don't move back) |
| `unarchive_project` | `{ space, project (an archived project's name), name? }` | space, project, color, archived: false. Goes to the end of the order; refused when an active project in the space has the name (give `name` to restore under a new one) or the space is archived. With two archived namesakes, the most recently archived |
| `create_label` | `{ name (≤ 40, unique in the workspace), color? = gray }` | name, color |
| `delete_issue` | `{ key, confirm (must equal the key) }` | deleted (key), title, subIssues (keys), comments (count, sub-issues' included). A wrong confirm deletes nothing. `destructiveHint: true`; the description says ask first |
| `update_status` | `{ status (name), name? (≤ 40, unique), color? (palette name or "default") }` (at least one) | name, category, color. The category is fixed |
| `reorder_statuses` | `{ statuses: string[] }` (every status name exactly once) | all statuses (name, category, color) in the new order |

Client setup verified today: Claude Code takes `claude mcp add --transport http pantry https://<app>/api/mcp --header "Authorization: Bearer <token>"`; Cursor's `mcp.json` takes `"url"` plus `"headers": { "Authorization": "Bearer ${env:PANTRY_TOKEN}" }`. The token screen shows both snippets.

### Acceptance criteria
- **M1:** `pnpm i && pnpm dev` runs Convex dev (a local anonymous backend; no Convex login) + web locally. `pnpm turbo typecheck lint test` passes, and a GitHub Actions workflow runs it on push. A Deploy Button run on a fresh Vercel account reaches the setup screen; the first sign-up becomes owner, with default statuses (Backlog, Todo, In Progress, In Review, Done, Canceled) and a sample `PAN` project. A second sign-up without an invite is rejected by the server. `GET /api/instance` returns `{ name, convexUrl, convexSiteUrl, serverVersion, minAppVersion, needsSecret }`. A redeploy keeps `BETTER_AUTH_SECRET` (you stay signed in). Button click to signed-in workspace takes under 10 minutes.
- **M2:** an owner creates an invite for an email and the partner joins through the link. Create, edit and move issues in list and board views, with sub-issues one level deep. Every change shows in a second browser within 1 second without a reload, and leaves an activity row. Tauri spike: a dev build connects to the deployed instance and signs in.
- **M3:** every shortcut in §4 works and shows in the `?` help. The command palette finds issues by key and title. Status, assignee and priority changes appear before the server confirms them (optimistic). "My issues" lists open issues assigned to me. URL filters (status, assignee, label, priority) narrow the list and board and survive a reload.
- **M4:** create, name, revoke and list tokens; a revoked token gets 401 on the next call. The seven issue tools (the organising tools came after M4) pass `convex-test` and handler tests. Claude Code, using the snippet, completes this script on a real issue: read it, read the context doc, move it to In Progress, comment, add a sub-issue, move it to In Review. Each step shows "via MCP" under your name.
- **M5 (Mac app, moved to v0.2 by Kris on 27 Oct 2026):** `apps/desktop` builds from the static `packages/app` build. First launch asks for a server URL, rejects one whose `/api/instance` doesn't answer ("not a Pantry server"), shows "update your server" when the server's `serverVersion` is older than the app supports, then signs in. Servers are stored as `servers[]` + `activeServerId` (Store plugin), never a single URL field; each server's session token lives in the macOS Keychain keyed by server id (nothing secret in the JSON); signing out removes only that server's Keychain item; a unit test loads a one-server list and adds a second without migration. A global hotkey opens quick-add and creates an issue in the last-used project; the menu bar item offers quick-add and open; assigning an issue to me from another browser shows a macOS notification. A signed, notarized DMG opens on a clean Mac without Gatekeeper warnings, and the updater installs a newer test release from a GitHub Release's `latest.json` (Kris runs the signing steps).
- **M5, local mode (added by Kris, 31 Dec 2026; §9b):** on a Mac without Node, Docker or a Convex account, first launch → "Use it on this Mac" reaches a workspace without an account form. Everything on the web except people, invites and OAuth works, also with the internet off once the engine is there. Claude Code, using the snippet from Settings, does the M4 script against it. A page from another website open in a browser on that Mac gets no data and can't write. A second copy of the app can't open the same data. An app update from the release before keeps every issue, and a failed one leaves the data and the old functions working, with a clear message. A backup restores on a new Mac. "Move to a hosted Pantry" ends with the same issues, keys, comments, dates and counts on the server.
- **M6 (Launch):** `apps/site` is one page with the six sections in §9e, and its deploy, GitHub and demo links resolve. With `DEMO_MODE=1`: a visitor lands in the seeded workspace without signing up; MCP, token and invite functions throw (tests); the hourly reset restores the seed (`convex-test` on the reset function); writes over the rate limit are rejected (test). App and site use the same `packages/ui` tokens in dark and light.
- M6 is split into one-PR tasks when it starts. M5 (above) is now a v0.2 milestone; its criteria stand as written.

### Suggested `CLAUDE.md`
Standalone copy: `CLAUDE.md` next to this spec (put it at the repo root). It now lives in the repo as `AGENTS.md`, which the root `CLAUDE.md` imports, with scoped `AGENTS.md` files in packages/backend, packages/app and packages/ui.
```md
# Pantry
Open-source (MIT) Linear-style issue tracker for 1–3 people working with AI coding agents.
Full spec: docs/PANTRY-SPEC.md. Its §10b "Build plan" (versions, schema, functions, MCP tools, tasks,
acceptance criteria) wins over the summaries elsewhere. Build only what the current task lists.
Open questions (spec §12): if Kris hasn't answered one, use its ★ default and keep going.

## Working rules
- When Kris asks for a merge to `main` or a release, that includes the push. Run `pnpm check` first, then push `main`,
  and for a release its tag too (CONTRIBUTING.md → Releasing); the Release workflow makes the GitHub Release. Don't push
  unasked. A force-push, or moving a tag that's already pushed, needs Kris's OK each time.
- Never deploy or publish in any other way: no `vercel`, `npx convex deploy`, `npx convex env set` on a cloud
  deployment, `npm publish` or app signing. Kris runs anything else that needs real accounts.

## Stack
pnpm + Turborepo, Node 24. Next.js 16 App Router (apps/web), Convex (packages/backend/convex),
Better Auth via @convex-dev/better-auth 0.12.6 (better-auth pinned ~1.6.33, never 1.7), Tailwind v4,
shadcn/ui on Base UI with our design system (packages/ui), MCP via mcp-handler 2.x (packages/mcp, served at apps/web /api/mcp),
Tauri v2 Mac app (apps/desktop, v0.2), one-page landing site (apps/site, M6).

## Rules
- All business logic lives in Convex functions. apps/* and packages/mcp are thin adapters.
- packages/app is client-only: no next/* imports, no server components (it must build statically for Tauri).
- Every public Convex function calls requireMember(ctx) or requireToken(ctx, token) first.
  MCP functions resolve everything inside the token's workspace and return "not found" otherwise.
- Every issue write updates updatedAt and inserts one activity row (via "app" or "mcp").
- Status changes (app or MCP) go through the one helper behind issues.move; issues.update never changes status.
- Model: Workspace → Space → Project → Issue. A space (product or client) owns the issue key, counter, context doc
  and views; a project is an optional workstream inside one space. An issue's project must be in its space.
- Sub-issues: one level, no loops, always inherit the parent's space and project (one shared helper, app and MCP).
- Never store plain tokens; SHA-256 hash only. Generate randomness in actions.
- Product name, default issue key and token prefix come only from packages/backend/convex/lib/brand.ts
  ({ name: "Pantry", defaultKey: "PAN", tokenPrefix: "pan_" }).
- Use packages/ui components (shadcn on Base UI, restyled to our tokens) before writing new UI; no stock-looking shadcn.
- Animate only with the motion tokens in packages/ui, and give every animation a reduced-motion branch.
- Schema changes must be backward compatible (add optional fields first, migrate, then tighten): docs/MIGRATIONS.md.
  The Spaces release ships a TRANSITIONAL schema; read rows through convex/lib/model.ts, never raw.
- Optimistic updates always build new objects; never mutate what localStore.getQuery returns.
- Keyboard shortcuts are registered only through the shortcut registry in packages/app (it also drives the ? help).
- Do not build: GitHub PR integration of any kind, agents running inside the app,
  a public REST API (except `POST /api/chef/work`), webhooks, saved views UI, cycles, AI helpers, appearance themes
  beyond light, dark and a personal accent colour, a hosted plan, Cloudflare deploy, or anything on the spec's "Never" list.

## Commands
pnpm i · pnpm dev · pnpm turbo typecheck lint test
Convex without a login (agent feedback loop): cd packages/backend && CONVEX_AGENT_MODE=anonymous npx convex dev --once

## Done means
Typecheck, lint and tests pass; the task's "Done" line and the milestone's acceptance criteria are met;
README updated if setup changed.
```

### First tasks (M1)
1. **Scaffold:** pnpm workspace (`packageManager` pinned), Turborepo, the folders above, shared tsconfig and ESLint, MIT LICENSE, `CLAUDE.md` at the root, this spec at `docs/PANTRY-SPEC.md`, `.env.example`. Done: `pnpm turbo typecheck` passes on empty packages.
2. **Backend:** `convex.config.ts` with the Better Auth component and declared env vars, `auth.config.ts`, `auth.ts` (email + password, invite-only hook), `http.ts`, the full schema, `lib/brand.ts`, `requireMember`. Done: `npx convex dev` deploys locally; `convex-test` covers the sign-up guard.
3. **Bootstrap:** `setup.createWorkspace` (only while there are no members): workspace, owner member, default statuses, sample space (no projects) and its context doc. Done: tests cover first run and a rejected second run.
4. **Design system** (§9d): shadcn CLI in `packages/ui` with Base UI (★ `base-mira`, compared against `base-nova`), our tokens (fonts per Q5 ★, type scale, density, 12-step greys, monochrome primary (Q6 c), status/priority colours, radii, motion), the theme provider, the components M1–M2 need restyled to them (button, input, field, dialog, dropdown, popover, tooltip, sidebar, command, badge, avatar, tabs, toast), status/priority glyphs and label chips, and a dev-only `/design` page in `apps/web`. Done: `/design` shows every token and component in light and dark, and Kris approves the look before M2 screens start.
5. **Web shell:** `ConvexBetterAuthProvider`, sign-in/sign-up pages (shadcn login block, restyled), setup screen, app shell with the sidebar (§9d), empty workspace page, `/api/auth/[...all]`. Done: sign up locally and land in an empty workspace.
6. **`/api/instance`:** Done: returns the JSON above (`needsSecret` is true only while `BETTER_AUTH_SECRET` is unset).
7. **Deploy:** `scripts/vercel-build.sh`, `apps/web/vercel.json`, README Deploy Button with the Convex integration and `root-directory=apps%2Fweb` (§10). Done: the M1 deploy criterion, run by Kris on a fresh account; record which Root Directory route worked and whether the Marketplace key could set env vars.
8. **CI:** GitHub Actions workflow for typecheck, lint and test (no deploys). Done: a local run of the same steps passes; green on the PR once Kris pushes it.

### Testing setup (checked 26 Oct 2026)
- `packages/backend`: `vitest`, `convex-test`, `@edge-runtime/vm`; `vitest.config.ts` sets `environment: "edge-runtime"` ([convex-test docs](https://docs.convex.dev/testing/convex-test)). Convex functions live in `packages/backend/convex`, so tests pass `import.meta.glob("./**/!(*.*.*)*.*s")` from a `convex/test.setup.ts` as the second argument to `convexTest(schema, modules)`.
- The Better Auth component registers in tests with `@convex-dev/better-auth/test` (0.12.6 exports `register(t, name = "betterAuth")`, which calls `t.registerComponent`; it ships as TypeScript source using `import.meta.glob`, so it only works under Vitest/Vite).
- Keep the Better Auth lookup behind one helper (`getAuthUserId(ctx)` in `convex/lib/auth.ts`) so most tests just seed a `members` row and use `t.withIdentity(...)`; only the sign-up guard test needs the registered component.
- Known gaps of the mock: text search returns prefix matches unsorted (so `issues.search` ranking is checked by hand), and no size or time limits. Every milestone ends with a manual run on a real Convex dev deployment.

### M2 tasks
1. **Invites:** `invites.create/revoke/list/accept`, invite screen in settings, sign-up page that reads `?invite=`. Done: tests for expired, revoked, wrong-email and reused tokens; your partner joins locally from a link.
2. **Tauri spike** (throwaway branch is fine): bare `apps/desktop` loading a static build of one `packages/app` screen, Better Auth cross-domain sign-in against the deployed M1 instance. Done: the M2 Tauri criterion, plus a short `docs/spikes/tauri-auth.md` (what worked, trusted origins needed, blockers).
3. **Workspace data:** `workspace.current`, `spaces.*` (then named `projects.*`; renamed 26 Oct 2026), `labels.*`, `statuses.*` and their settings screens; `docs.getContext/saveContext` with the context doc in `MarkdownEditor`. Done: tests for key uniqueness, label removal cleaning `labelIds`, status reorder.
4. **Issues backend:** `issues.create/update/move/remove/get/listBySpace/listMine` (`listBySpace` was `listByProject`), activity rows, `sortOrder` rules. Done: tests for numbering under repeated creates, one activity row per changed field, `completedAt` set/cleared by category, column renumbering below the `1e-9` gap, sub-issue depth limit.
5. **List view + issue detail:** grouped list by status, issue page (title, description and comments in `MarkdownEditor`, properties, sub-issues, activity). Done: create/edit/comment flows work in two browsers with live updates; a markdown fixture set round-trips through the editor unchanged.
6. **Board view:** columns per status with drag to `issues.move` (`@dnd-kit/core` 6.x, card drop on the motion tokens). Done: drag within and across columns persists order after reload and shows live in the second browser.
7. **`sync-upstream` Action** (§10): manual + daily workflow that opens a PR from the latest release tag. Done: dry run against a test clone opens the PR; no auto-merge.

### M3 tasks
Checked 26 Oct 2026: [tinykeys](https://www.npmjs.com/package/tinykeys) 4.0.1 README (sequences like `"g i"`, each press within 1000 ms, `$mod`, ignores `input`/`textarea`/`select`/`[contenteditable]` by default) and Convex's [optimistic updates](https://docs.convex.dev/client/react/optimistic-updates) docs (`useMutation(...).withOptimisticUpdate((localStore, args) => …)` with `getQuery`/`setQuery`; rolled back when the mutation completes; mutating objects in place corrupts client state).
1. **Shortcut registry:** one `shortcuts.ts` registry in `packages/app` on tinykeys, with a scope stack (dialog or palette, then issue detail, then list/board) so `Esc`, `J`/`K` and letter keys go to the top scope; the `?` help is generated from the registry. Done: every §4 shortcut fires in the right scope and never while typing; a unit test checks the help lists every registered shortcut.
2. **Command palette** (§9d): shadcn Command restyled, with our ranking and motion, listing registry actions plus debounced `issues.search` results. Done: typing `PAN-42` or a title word jumps to the issue, and every action listed runs.
3. **Selection and quick edit:** `J`/`K` selection, `X` multi-select, and `S`/`A`/`I`/`L`/`P`/`D` pickers acting on the selection (one mutation per issue; `S` uses `issues.move`). Done: works in list and board views.
4. **Optimistic updates:** `withOptimisticUpdate` on `issues.move` (status and drag), `issues.update` (assignee, priority) and `comments.add`, updating the cached `issues.listBySpace` and `issues.get` results with new objects. Done: with the network throttled in devtools, changes show at once; a forced server error rolls back with no stuck state.
5. **My issues and filters:** the My issues screen on `issues.listMine`; a filter bar (status, assignee, label, priority) kept in URL params and applied client-side to list and board; `/` to filter the current view by title. Done: the M3 criteria above.

### Model change: Spaces → Projects (26 Oct 2026, after M3)
Kris added a level: **Workspace → Space → Project → Issue**. Today's "project" (key, counter, context doc, views) became a **space** (a product or a client, `spaces.kind`); a **project** is now an optional workstream inside a space. Built on its own branch after M3: schema, `spaces.*`, `projects.*` (create/update/archive/reorder), `issues.listBySpace`, project fields on issues, sidebar spaces with their projects, a Project filter, Group by project on list and board, project pickers and chips, space settings with a Projects list, `G` then `S`, palette entries. MCP tool names and inputs above already use the new terms (M4 builds them). Done: tests for project-in-wrong-space rejection, sub-issue inheritance of space and project, archive leaving issues unassigned, MCP project lookup by name with the valid-names error, and cross-workspace "not found" for the new fields.

### M4 tasks
1. **Tokens:** `tokens.create` (action: random token, hash stored by an internal mutation), `revoke`, `list`, and the User settings screen with the Claude Code and Cursor snippets (§MCP tools). Done: the token is shown once; tests show a revoked token is rejected by `requireToken`.
2. **`convex/mcp.ts`:** `verifyToken` plus one public function per tool, all calling the same internal helpers as the app with `via: "mcp"`. Done: `convex-test` per tool, including the cross-workspace "not found" test (spaces and projects included), sub-issue space and project inheritance, and project lookup by name with the valid-names error (the resolvers in `convex/lib/spaces.ts` are already tested).
3. **`packages/mcp` + `/api/mcp`:** zod input schemas, by-name resolution with the valid-values error, and the `withMcpAuth` route. Done: handler tests call each tool with a stub `authInfo`; a request without a token gets 401.
4. **"via MCP" and `lastUsedAt`:** the tag on comments and activity rows, and the 10-minute `lastUsedAt` throttle. Done: shown in the issue detail; a test covers the throttle.
5. **Real-client run:** Kris runs the M4 Claude Code script on his instance and adds the server to Cursor too. Done: the M4 criterion, with notes in `docs/spikes/mcp-clients.md`.

### Onboarding and workspace modes (27 Oct 2026, after M4)
Kris brought Client/Product modes forward and asked for onboarding. Built on `feat/onboarding`:
1. **Mode:** optional `workspaces.mode` (`product` | `client` | `both`), `workspace.setMode` (owner), Workspace settings → General. One vocabulary helper in `packages/app/src/lib/vocabulary.ts` turns the mode into the UI's words ("Products", "Clients", "Products and clients", "New client"…), the default kind of new spaces and the sidebar/Home groups. With one kind, spaces of the other kind (from an earlier mode) still show under their own heading; with both, a space without a kind is a product. `get_workspace` returns `mode`; MCP otherwise says "space".
2. **Onboarding** at `/welcome` (`packages/app/src/screens/welcome.tsx`, steps in `src/onboarding/`). The shell sends any member without `onboardedAt` there once (existing owners and members included). Owner: work → products/clients → team → agent → finish; members: welcome → agent → finish. Writes go through the existing functions (`spaces.create`/`update`, `invites.create`, `tokens.create`, `workspace.setMode`) plus `onboarding.describeSpace` and `onboarding.complete`. "Run setup again" (Workspace settings → General, palette) and "Show onboarding" (user menu, palette) open `/welcome?again=1`, which starts from the current values and only adds what's new. Enter continues (a page-local key like a dialog's; the app's shortcuts aren't bound there), steps slide on `spring.smooth` and only fade with reduced motion.
Done: backend tests (mode default, set and change, owner only; kind defaults; completion per member and re-run without duplicates; owner-only invites; key validation and the fixed-key rule; sample rename in place; one-line summary fill-once), vocabulary tests, and a browser run on a production build for each mode, a partner joining, an owner from before the change, and a re-run.

## 11. Roadmap
**v0.1 — "Leave Linear"** (each milestone shippable):
1. **M1 Deploy button works:** monorepo skeleton, design system (`/design` approved by Kris), schema, `vercel.json` + `vercel-build.sh` (Convex deploy, auto `BETTER_AUTH_SECRET` and `SITE_URL`), Better Auth email+password, first sign-up = owner, `/api/instance`, setup screen. Ships when a fresh deploy from the button reaches a signed-in empty workspace in under 10 minutes.
2. **M2 Invite + issues core:** invite links (partner joins), `sync-upstream` Action, Tauri connect + sign-in spike against a deployed instance; then spaces (then called projects), issues, statuses, labels, priority, sub-issues, list + board, issue detail, comments, activity.
3. **M3 Speed:** command palette, all shortcuts, optimistic updates, search, My issues.
4. **M4 MCP:** personal API tokens, `/api/mcp` with the seven tools, context doc, "via MCP" labels. → Kris + wife switch over.
5. **M6 Launch:** design tokens polished across app and site; one-page landing site (`apps/site`); live demo deployment (seed, hourly reset, rate limits).

**v0.2 — Mac app (phase 2, M5; Kris, 27 Oct 2026):** Tauri build, server URL + sign-in (servers stored as a list + Keychain sessions, §8), quick-add hotkey, menu bar, notifications, signed DMG + updater. The M2 sign-in spike (`apps/desktop`, `docs/spikes/tauri-auth.md`) stays as its starting point.
**v0.2:** saved views, optional cycles (off by default), AI helpers (notes → issues, split, duplicates, "what to do today"), MCP OAuth, public REST API, issue import.
**v0.2 — Multiple instances in the Mac app:** Slack-style server switcher in the sidebar (add server, per-server sign-in, `Cmd+1…9`, per-server notifications and badges); no data model change thanks to the v0.1 `servers[]` list.
**v0.2 — Local mode (part of the Mac app's v1; Kris, 31 Dec 2026):** Convex's engine on the Mac, functions pushed without Node, an account the app makes itself, MCP from the engine, backups, and a move to a hosted Pantry (§9b, `docs/spikes/local-mode.md`).
**Later ideas:** per-mode home views (e.g. a client overview); MonoCode-style appearance customisation; hosted option and Cloudflare one-click hosting (both parked, §12); docs/wiki; roadmaps; email notifications; multiple workspaces.

## 12. Open questions for Kris
Answer with the letter. **If Kris hasn't answered a question, Claude Code builds with its ★ default and doesn't wait.**

**Blocks M1 (deploy button, schema, auth)**
1. **Name and issue key — decided (Kris, 26 Oct 2026): Pantry, key `PAN`, token prefix `pan_`.** Still Kris's to pick before M1 task 7 (Deploy): the GitHub repo name (the plain `pantry` names are taken) and the domain.
2. **Sign-in methods in v0.1:** (a) ★ email + password only; (b) also GitHub OAuth (needs an OAuth app id + secret per instance); (c) magic link (needs an email provider key). Affects: setup steps, secrets, Mac app sign-in.
3. **Vercel plan for your own instance:** (a) ★ Hobby, if your use counts as personal (Hobby is non-commercial only); (b) Pro from day one. Affects: cost and what the README tells self-hosters.
4. **Preview deployments:** (a) ★ production-only deploys by default; (b) every Vercel preview gets its own fresh Convex backend, seeded. Affects: the build script, deploy key setup, Convex usage.

**Blocks later milestones**
5. **Font (M1 web shell):** (a) ★ Geist / Inter / Geist Mono; (b) Geist / Geist Mono only; (c) Inter / JetBrains Mono. Affects: `packages/ui` tokens for app, site and Mac.
6. **Default accent colour — changed on 22 Dec 2026 to Arc's blue (§9c); first answered (Kris, 26 Oct 2026): (c) none, monochrome** with white primary buttons like MonoCode and the same vibe as Linear. (Options were (a) amber, (b) violet, (c) none.) Users can still pick an accent later with the accent picker (later versions).
7. **Linear data (M4 switch-over):** (a) ★ start fresh, keep Linear read-only for history; (b) a one-time import of open issues; (c) a full import with comments. Affects: M4 scope.
8. **First MCP clients (M4):** (a) ★ Claude Code and Cursor with a static bearer token (checked 26 Oct: both docs show a custom `Authorization` header); (b) a client that needs OAuth, which pulls MCP OAuth into v0.1. Affects: M4 scope and auth work.
9. **Mac app timing — answered (Kris, 27 Oct 2026): (b) web-only v0.1, Mac app in v0.2 (phase 2).** (Options were (a) in v0.1 as M5; (b) web-only v0.1, Mac app in v0.2.) Affects: when you need the paid Apple Developer account for signing and notarization.
10. **Live demo (M6):** (a) ★ on your Convex free plan, writes allowed, hourly reset; (b) read-only demo; (c) no demo at launch, screenshots and video only. Affects: M6 scope, rate limits, cost.

**Defaults Kris can override** (picked during research, never confirmed by Kris; the build uses them unless he says otherwise)
- **Start fresh** and keep Linear read-only for history (Q7 ★).
- **Six fixed statuses** (rename, recolour, reorder only; no add or delete in v0.1).
- **Hard delete** of issues after a confirm dialog (no trash).
- Boards and lists **hide done and canceled issues older than 14 days** (toggle to show them).
- **Sub-issues one level deep**, no nesting.
- Invite links **expire after 7 days**.
- shadcn style **`base-mira`** (compact), unless `base-nova` looks better in M1 task 4.
- **Tiptap 3** for the markdown editor.

**Can decide later (not blocking)**
- Domain for the landing page and demo.
- Theme preset names and which ones ship first (later versions).
- Landing-page positioning: market check suggests leading with "deploy in 10 minutes, agents work your issues over MCP" rather than "Linear alternative" (market check, on the spec Page).
- Hosted option: not in v0.1 (non-commercial, no hosted plan). Revisit after launch if people ask; the live demo, one-click deploy and v0.2 local mode cover trying it without setup.
- **Cloudflare one-click hosting (post-launch). Feasibility checked 26 Oct 2026: workable, not for v0.1; rough effort 2-4 days plus a Workers smoke test in CI.**
  - *Works:* [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare) (npm 1.20.13, peer `next >=16.4.1`, matches our pin) runs App Router, Route Handlers, SSR, middleware and `after` on the Workers Node.js runtime. Not supported yet: Node Middleware, so keep `middleware.ts` Edge-compatible. Better Auth runs inside Convex (the Next route only proxies), so it should not care about the host. `mcp-handler` 2.x uses Web `Request`/`Response` and dropped Redis ([README](https://www.npmjs.com/package/mcp-handler)), so `/api/mcp` should run on Workers, but this isn't documented anywhere: test it.
  - *Deploy to Cloudflare button* ([docs](https://developers.cloudflare.com/workers/platform/deploy-buttons/), updated 12 Oct 2026): clones the repo into the user's GitHub/GitLab, builds with Workers Builds, auto-provisions Cloudflare resources from the Wrangler config, and asks for secrets listed in `.dev.vars.example` / `.env.example` (descriptions via `cloudflare.bindings` in `package.json`). It can't create a Convex project. Monorepos aren't fully supported: a subdirectory must be self-contained, so point the button at the repo root with a root `wrangler.jsonc` and a build script that builds `apps/web`. Unverified: whether a button-prompted secret is visible at build time (`convex deploy` needs the key then); fallback is a build variable the user adds once.
  - *Images:* `next/image` optimisation needs a Cloudflare Images binding (may cost) or a custom loader ([OpenNext images](https://opennext.js.org/cloudflare/howtos/image)); simplest for us is `images.unoptimized: true`, since the app has few images.
  - *Limits* ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)): Free plan is 10 ms CPU per request and 100k requests/day; Cloudflare says SSR and auth "typically use 10-20 ms", so server-rendered pages may hit error 1102 on Free. Keep pages client-rendered against Convex, or recommend Workers Paid. Worker size is 64 MiB uncompressed on both plans per Cloudflare's page (OpenNext's docs still quote 3/10 MiB compressed; measure in the spike).
  - *Convex without Vercel's integration:* follow Convex's [custom hosting](https://docs.convex.dev/production/hosting/custom) pattern: the build runs `npx convex deploy --cmd "<OpenNext build>"`, which sets the Convex URL env var for the frontend build. `BETTER_AUTH_SECRET` / `SITE_URL` use the existing setup-screen fallback.
  - *User steps:* (1) create a Convex project and copy its production deploy key; (2) click Deploy to Cloudflare and paste it as `CONVEX_DEPLOY_KEY`; (3) open the `workers.dev` URL and finish the setup screen.

_Resolved in this conversation (no answer needed): name Pantry / `PAN`; Tauri + React for the Mac app; GitHub PR integration removed; local mode is v0.2; Client / Product modes confirmed (later versions); the site is a single landing page; Arc UI removed, UI is shadcn/ui on Base UI with our own design system, a Tiptap markdown editor and a hand-built landing page; keep Arc's motion, command-palette and sidebar feel (§9d); default accent is none, monochrome (Q6 c)._
