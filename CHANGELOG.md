# Changelog

All notable changes to Pantry are listed here, newest first.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and Pantry uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). The version is the one `GET /api/instance` reports as
`serverVersion`.

## [Unreleased]

## [0.1.50] - 2026-12-30

### Changed

- **Pantry opens straight to your work.** When you come back, Home, My issues, Needs you, the last five spaces and the
  last ten issues you opened show what was there last time at once and catch up a moment later, instead of a blank page
  and "Loading…". Issues can be changed as soon as they're up to date. Every page opens sooner, and so does the first
  visit on a new device.
- **Your browser keeps a copy for that,** with the descriptions and comments of those ten issues, for up to seven days.
  It isn't encrypted, so sign out on a computer you share: that removes it.
- **Long lists are quicker.** In a list of 600 issues, moving with J and K and selecting with X take a third of the time
  they did. The list and My issues also open sooner, most of all on slower computers. Safari needs version 26 for this.
- **Less data for every open tab.** The number next to Needs you no longer brings the summaries of everything in review
  along, a chef that waits for work doesn't make every tab load them again, and a change to one issue sends a
  quarter less of its list.
- **Pages load less code.** The importer only loads when you go to Settings → Import and export, and a dialog library
  that Pantry never used is gone from every page.
- **Moving around is much quicker.** Opening an issue, going back, and switching between list, board, spaces and
  settings no longer wait for the web server, and the sidebar isn't loaded again each time. How much you notice depends
  on how far away your server is.
- **You keep your place in a list.** Going back from an issue puts the list, board or My issues where you left it, with
  the issue marked, so J goes on to the next one. Opened from the sidebar it starts at the top.
- **The list you came from is still there.** Going back to a list or space you had open in the last five minutes is
  instant, and it's up to date. An issue starts loading when you rest on its row or press it, and opens with its title
  and properties at once: the description and comments follow when the connection is slow.
- **Links and reloads open sooner.** The pages for lists, boards, issues, chefs and settings are made once per version
  instead of on every visit, so your host can serve them from close by, like Home. If you put a CDN of your own in
  front of Pantry, the deploy docs say how to use this. On Vercel, the sign-in check every page waits for goes straight
  to Convex instead of through a server function. Nothing changes in how you sign in.
- **Browser tabs say what's in them,** like "PAN-42 Fix the login", so you can tell them apart. Screen readers say it
  on every move, and the keyboard goes on from the new page.
- **Filters and grouping react at once.** Ticking a filter, clearing filters and switching between "By status" and "By
  project" no longer wait for the server.
- **The new issue dialog closes the moment you create an issue.** Tick "Create more" to add several in a row. If an
  issue can't be created, the dialog opens again with everything you typed and says why.
- **Needs you reacts on the click.** Moving, approving, sending back and answering show at once. If one can't be saved,
  it comes back in its place with a message, and your comment or answer is kept.
- **A tab that slept is up to date when you look at it.** After a laptop woke up, old data could stay on screen for up
  to a minute. Now the tab notices at once that its connection is gone.
- **Search shows issues as you type.** Issues from the lists you opened lately are there at once, the rest follow, and
  what was marked stays marked.
- **Deleting several issues is one step** instead of one after the other.
- **Opening Pantry asks the database for everything once** instead of twice.
- **Agents wait less.** Every tool call makes one trip to the database instead of two, and `check_in` one instead of
  three. Agents no longer wait for each other's writes. The further your server is from your database, the more you
  notice it.
- **A chef starts sooner.** `claim_issue` returns the whole issue with its comments and the space's context doc, so a
  chef can start after `check_in` and `claim_issue`.
- **The deploy docs say how to pick your regions.** Choose where Convex keeps your data before the first deploy, because
  it can't be changed later, and put the web functions next to it. Agents notice that most.

### Fixed

- Moving up with K no longer hides the marked issue under a group's header, and moving down with issues selected no
  longer hides it under the bar at the bottom.
- A new name for a space, project, label or status no longer jumps back to the old one for a moment.
- Clicking into a name and out again no longer undoes a change somebody else made to it in the meantime.
- Signing out counts at once in every open tab, also when your server can't be reached.
- An issue's title gets the right height again when you turn your phone or resize the window.
- A second filter ticked right after the first could undo it.
- Opening ⌘K again right after closing it with Esc puts the cursor in the search field again. What you typed went
  nowhere.
- With Convex on its own domain, the Vercel build could work out the wrong address for sign-in. It now uses the one
  Convex gives it.
- A very long comment or link in the Send back dialog no longer pushes its button off the screen.
- When the database can't be reached, an agent gets an error instead of hearing that its token is no good, which could
  make it throw away a good sign-in.
- Longer issue keys, like SHELF-10 or PAN-1024, broke over two lines in lists, on Home and in ⌘K, and the longest ones
  ran into the status next to them. They now stay on one line, and the titles in a list still line up.

## [0.1.43] - 2026-12-27

### Changed

- **Setting up a chef has its own window,** which opens as soon as you create one. It helps you choose between a
  terminal (recommended: waiting uses no quota) and a schedule, gives you the command, and shows at the bottom whether
  the chef has started. Next to it is what keeps a chef running: tmux, keeping the computer awake, and a Claude Code
  sign-in that lasts a year.

### Fixed

- The docs said `claude setup-token` is enough to stay signed in. You also have to set the token it prints as
  `CLAUDE_CODE_OAUTH_TOKEN`.

## [0.1.42] - 2026-12-27

### Added

- **Setup suggests your workspace's name and icon** from your website when you sign up with a work address
  (you@acme.com reads acme.com once). Change the name or remove the icon before you create the workspace. The icon
  shows in the sidebar, and the owner can remove it in Settings → General.

### Fixed

- **Going back from an issue returns to its project.** An issue's header now shows its project next to the space, and
  clicking it opens that project, with the view and filters you came from. `Esc` goes there too when you opened the
  issue from a link, Home or a search in another space; it used to go to the space, or to the last list you had open.
  Deleting an issue leaves you in the same place.

## [0.1.41] - 2026-12-27

### Added

- **Chefs: agents with their own name, job and limits.** Optional, and off until you turn them on in Settings →
  General. Create one, run one command in a terminal (Claude Code, Codex or Cursor), and assign it an issue. It works
  on one at a time (or as many as you allow), asks when something is yours to decide, and hands the work over for
  review, all under its own name. It starts by itself when there's work, usually within a minute, and uses none of your
  agent's quota while it waits. Its page shows whether it really runs and what it takes next. It can also find work
  by itself, from a label like "Ready for chefs". A reviewer chef can check finished work before you do. Agents still
  run on your side: Pantry never runs a model or touches your code. How to start:
  [Chefs](https://github.com/honeynjam/pantry/blob/main/apps/site/content/docs/chefs.md).
- **A chef pushes its work to a branch or merges it to main,** as you choose per chef and space. Branch is the default.
  Merging waits for your approval, unless you turn that off too.
- **Needs you.** One list, across spaces, of what waits on you: questions, issues to review, and chefs that are stuck
  or have stopped. It's in the sidebar, or press `G` then `N`. It works without chefs too.
- **Decisions.** An agent, or anyone in your workspace, can ask a question on an issue. The issue shows "Needs an
  answer" until a person answers. Works without chefs.
- **Eight new MCP tools:** `ask_decision` and `withdraw_decision` for any agent; `check_in`, `claim_issue`,
  `update_run`, `hand_over`, `review_issue` and `release_issue` for chefs, listed only with a chef's token.
  `get_issue` now returns questions with their answers, and what chefs did.

### Changed

- **Spaces show a letter in their colour instead of a mascot.** The mascots are the chefs now. Your space keeps the
  colour it had, and your first chef starts from the mascot you picked.

## [0.1.40] - 2026-12-23

Pantry-Review: manual

**Review this update before merging.** Every screen looks different, so expect merge conflicts if you changed colours or
styles. It also adds a few design files that aren't MIT: [NOTICE.md](NOTICE.md) says which, and what you can do with
them.

### Changed

- **A new look, built on [Arc UI](https://uiarc.dev).** Every screen is redrawn, in light and dark: a calmer sidebar that
  folds to icons, softer lists and boards, clearer dialogs and menus, and one blue for the main action and where you
  are. Shortcuts, links and data are the same. If you changed colours or styles in your copy, expect merge conflicts in
  `packages/ui` and `packages/app`.
- **Home shows your work first:** what's open, due in the next seven days and overdue, then the issues to look at first,
  then your products and clients.
- **The docs have search and dark mode:** press `/` or `⌘K` to find a page, a section or an MCP tool. An outline follows
  what you're reading, and any page copies as Markdown to hand to an agent.
- **Issues are easier to read on a phone:** the description, properties and activity are one page that scrolls together.
- **Editing several issues is easier:** a bar at the bottom says how many are selected and changes their status,
  assignee, labels or priority. Right-click an issue and choose **Select** to start one without the keyboard.
- **Easier on a touch screen:** buttons, menus and the icons in a list are bigger to tap.
- **A few design files aren't MIT:** two stylesheets and part of the sidebar come from Arc Pro. You can run and change
  them as part of Pantry, but not reuse them on their own. See [NOTICE.md](NOTICE.md).

### Fixed

- **Closing the new issue dialog or the command palette puts you back where you were** in the list, so `J`, `K` and the
  other keys carry on from the same issue.
- **Sub-issue progress stays right while you filter.** A filter that hid some sub-issues made "1/3" read "1/1".

### Security

- **Next.js 16.4.6**, up from 16.4.3, which npm lists seven moderate security advisories for. You get this once you merge
  this update and redeploy.
- **Other packages with advisories are updated too:** Convex 1.52 (with a fixed `ws`), Vite, Papa Parse, Hono and their
  dependencies. What's left needs Better Auth 1.7, which Convex's Better Auth component doesn't support yet; the serious
  ones there are in the Magic Link, OAuth Proxy and device login plugins, which Pantry doesn't use.

## [0.1.34] - 2026-11-07

### Changed

- **Sync upstream checks for a new release every day** instead of every Monday, so an update PR opens (and, with
  `SYNC_AUTO_MERGE=true`, merges) within a day of a release. When there is nothing new, the run finishes in seconds
  and changes nothing. You get this once you merge this update.

## [0.1.33] - 2026-11-07

### Added

- **Right-click menus.** Right-click an issue in a list, on the board, in My issues or among an issue's sub-issues to
  change its status, priority, assignee, labels, project or due date, open it in a new tab, add a sub-issue, copy
  its link, key or title, or delete it. On a selected issue the menu acts on the whole selection. Spaces and
  projects in the sidebar get one too (open, new issue, rename, colour, copy link, archive). `Shift+F10` opens it
  from the keyboard.
- **Drag and drop in the list.** Drag rows to reorder them or into another group to change status (or project, when
  grouped by project), with the same order as the board. Selected issues move together; Space and the arrow keys
  drag from the keyboard, and Esc cancels. In My issues, dragging changes status only.

### Changed

- **The board looks and works more like Linear's.** No boxes around columns, just a quiet header with **+** and
  **…** on hover. Flatter, denser cards: key and assignee, a two-line title, then one line of metadata (bare
  priority icon, sub-issue progress, due date, project, compact labels with "+2" for the rest). Empty columns are
  hidden in a Hidden columns list you can drop onto; selected cards drag together, leaving a placeholder. On touch
  screens, hold a card briefly to drag it, so swiping scrolls.
- **Lists, the board and settings scroll inside the window** instead of scrolling the whole page, so group headers
  stay in view and each board column scrolls on its own.

## [0.1.32] - 2026-11-03

### Added

- **Import from Asana, Shortcut, Jira or any CSV.** Settings → Import and Export now lists five sources, each with
  where to find its export. Asana (one CSV per project, several at once; sections become statuses, subtasks
  sub-issues), Shortcut (teams become spaces, epics projects, tasks a checklist) and Jira (keeps issue numbers,
  epics become projects, sub-tasks sub-issues, comments come along, several files for exports past Jira's limit)
  are marked Beta. **Other CSV** takes ClickUp, Trello, Notion or spreadsheet exports: you pick which column is
  the title, status, assignee and so on. Every source gets the same review, editable status and priority mapping,
  and safe re-imports. A file dropped on the wrong source is recognised, with a switch to the right one.

## [0.1.31] - 2026-11-02

### Added

- **Import from Linear, and export.** Settings → Import and Export takes Linear's CSV export: each team becomes a
  space (keeping its issue numbers when the key matches), with its projects, labels, statuses, sub-issues, due
  dates and assignees matched by email. You review everything before it's written, and importing the same file
  again skips what's already there. Linear fields Pantry doesn't have (milestones, initiatives, relations…) go into
  a note at the end of each description. Any member can download the workspace as JSON (everything) or the issues
  as CSV.

## [0.1.30] - 2026-11-02

### Added

- **Connect Claude and ChatGPT with just the URL.** Claude (claude.ai, Desktop, mobile) and ChatGPT can't send an
  API token, so they couldn't connect before. Now you add a custom connector with `https://<your-app>/api/mcp`, sign
  in to Pantry in the window that opens and press Allow. The app acts as you, exactly like an API token. Settings →
  API tokens has the steps for each, and lists your **Connected apps** with a Disconnect button. Claude Code and
  Cursor keep working with API tokens as before.

### Fixed

- The Vercel build no longer logs `npm warn Unknown env config "cache-dir"`: the build scripts run the Convex CLI
  with `pnpm exec` instead of `npx`.

## [0.1.21] - 2026-10-30

### Fixed

- **The docs link check no longer times out in CI.** It rendered every docs page with syntax highlighting just to
  read the links, which took over 60 seconds on a slow GitHub runner and failed update PRs. It now skips the
  highlighting and runs in well under a second.
- When `SYNC_UPSTREAM_TOKEN` lacks _Actions: Read_, an update PR that should merge by itself now says so in a comment
  ("add Actions: Read, then re-run CI") instead of failing with a bare HTTP 403 in the workflow log.

## [0.1.2] - 2026-10-30

### Fixed

- **CI no longer fails at random on update PRs.** Tests had vitest's 5-second limit, which GitHub's shared runners
  sometimes exceed on healthy tests, so an update PR could fail CI for no real reason and, with
  `SYNC_AUTO_MERGE=true`, wait for you instead of merging. Every test package now allows 30 seconds.

## [0.1.1] - 2026-10-30

Automatic updates now work on every GitHub plan, including private repos on GitHub Free. This update changes files
under `.github/workflows`, so Sync upstream needs the `SYNC_UPSTREAM_TOKEN` secret to push it
([Updating your instance](https://github.com/honeynjam/pantry#updating-your-instance)).

### Changed

- **Automatic updates work on any GitHub plan.** Private repos on GitHub Free can't use GitHub's auto-merge or
  require status checks, so `SYNC_AUTO_MERGE` didn't merge anything there. Now, when GitHub's auto-merge isn't
  available, Sync upstream merges the update PR itself once CI has passed on it, using `SYNC_UPSTREAM_TOKEN`, so
  the merge deploys and is watched like one of yours. Setup is the token (with _Actions_ read added) plus
  `SYNC_AUTO_MERGE=true`; no repo settings needed. The same rules hold: never the first update, a release marked
  for review, a conflicting PR, a PR whose CI failed (it comments) or one someone else pushed to. Without the
  token it comments on the PR saying it's needed. Where GitHub's auto-merge is available it's still used. See
  [Automatic updates](https://github.com/honeynjam/pantry#automatic-updates-opt-in).
- With GitHub's auto-merge allowed but no required checks, update PRs no longer merge the moment they open: they
  now wait for CI as above.

## [0.1.0] - 2026-10-29

Pantry-Review: manual

**Review this update before merging.** For most copies it's the first update, which replaces files wholesale:
if you edited files in your repo, put your changes back on the PR branch first. If your copy is older than 0.0.1
(from before spaces), the deploy also moves your data to spaces; watch the Vercel build, and see
[docs/MIGRATIONS.md](https://github.com/honeynjam/pantry/blob/main/docs/MIGRATIONS.md#if-it-fails) if it stops. This update adds files under `.github/workflows`, so Sync
upstream needs the `SYNC_UPSTREAM_TOKEN` secret to push it
([Updating your instance](https://github.com/honeynjam/pantry#updating-your-instance)).

Onboarding and products or clients for new and existing workspaces, agents that can organise your work over MCP
(20 tools in all), and updates that can merge and deploy themselves if you want them to.

### Added

- **Onboarding.** Right after setup, a short full-screen walk-through: what you work on (products, clients or
  both), your first products or clients (the unused sample space can be renamed, key included, and each can
  take one line for its context doc), invites, connecting your agent, theme and the keys to know. Invited
  members get a shorter version on first sign-in. Existing owners and members see it once after updating.
  Settings → General → **Run setup again** and the user menu's **Show onboarding** bring it back.
- **Products, clients or both.** The workspace's work type sets the words: "Products" or "Clients" in the
  sidebar, settings, Home and the palette, and new spaces start as that kind. With both, the sidebar and Home
  group them and the new-space dialog asks which. Owners change it in Settings → General; existing spaces keep
  their kind. `get_workspace` over MCP now returns the `mode`.
- A space's key can now change while the space has never had an issue (`spaces.update`; onboarding uses it to
  rename the sample). Once the first issue exists, the key is fixed as before.
- **Agents can organise work over MCP**, not just work single issues: `get_workspace` to see spaces, projects,
  statuses, labels and people in one call; `search_issues`; `create_space` and `update_space`;
  `update_space_context` to rewrite a space's context doc; `create_project`, `update_project` and
  `archive_project`; `create_label`. `update_issue` can now also change the title, description and due date.
  Everything shows under your name, tagged "via MCP". Deleting spaces, comments or labels, archiving spaces,
  adding or removing statuses, invites, members and tokens stay app-only.
- **Restore archived projects.** Space settings → Projects has an Archived list with Restore, and agents can use
  `unarchive_project`. A restored project goes to the end of the list; issues that were in it when it was
  archived stay without a project. If an active project has the same name, rename one of them first.
- **Agents can delete issues and edit statuses over MCP:** `delete_issue` (only when `confirm` repeats the
  issue's key; sub-issues and comments go too), `update_status` (rename or recolour) and `reorder_statuses`.
- **Automatic updates (opt-in).** Set the repository variable `SYNC_AUTO_MERGE` to `true` and Sync upstream
  turns on GitHub's auto-merge for its update PRs, so ordinary updates merge, and deploy, by themselves: after
  your required checks pass, or straight away if there are none. It never auto-merges the first update of your
  copy, a release marked for review, or a PR that conflicts with your own changes. If GitHub refuses (auto-merge
  not allowed, for example), it comments on the PR with the setting to change. Setup:
  [Automatic updates](https://github.com/honeynjam/pantry#automatic-updates-opt-in).
- **Releases can ask for a review.** When a release's notes say so, its update PR opens with "Review before
  merging", and it's never merged automatically.
- **Hear about updates that didn't deploy.** A new "Watch update deploys" workflow watches Vercel's production
  deploy after an update PR merges. If it fails (for example, the data migration stopped) or hasn't finished in 30
  minutes, it opens an issue "Pantry vX.Y.Z didn't deploy" with the build link and the fix. On by default; set
  the repository variable `PANTRY_DEPLOY_WATCH` to `false` to turn it off.

### Fixed

- The Deploy button now sets Vercel's Root Directory to `apps/web`, so the first build works without changing
  any settings.

## [0.0.1] - 2026-10-27

The first release. Pantry runs on your own Vercel and Convex accounts, for one to three people, and your agents
work on its issues over MCP. The Mac app is not in this release yet.

### Added

- **Deploy your own** with the "Deploy with Vercel" button. Vercel copies the repo into your GitHub account, the
  Convex integration creates your backend, and one build deploys both. Only production deploys run: preview builds
  are skipped, so they never touch your data. If the build stops (for example, Root Directory isn't `apps/web`),
  its message says how to fix it.
- **Setup screen.** On a new instance you create your account and workspace and become its owner. From then on
  sign-up is invite-only. If the deploy couldn't set the auth secret, the screen shows the one command that fixes
  it.
- **Invites.** The owner creates an invite link for an email address in Settings → Members and sends it themselves
  (nothing is emailed). A link works once, for that address, for 7 days, and can be revoked. The sign-up page
  pre-fills the invited email, and says so plainly when a link has expired, been revoked or already been used.
- **Spaces and projects.** A space is a product or a client: it has its own issue key (`PAN-1`, `PAN-2`, …), a
  Markdown context doc for your agents to read, and its issues. Projects are optional workstreams inside a space.
  Every space gets a felt-card pantry avatar (toast, a jam jar, a cookie…) picked at random; change it when you
  create the space or later in its settings. Spaces and projects can be archived.
- **Issues** with a title, Markdown description, status, priority, assignee, labels, due date and comments.
  Sub-issues go one level deep and always stay in their parent's space and project. Each issue keeps a timeline of every
  change.
- **List and board views.** The list groups a space's or project's issues by status. On the board you drag cards between and
  within columns, with the mouse or the keyboard. Changes show up for everyone in the workspace straight away,
  without a reload.
- **Keyboard first.** Press `?` for every shortcut. ⌘K opens the command palette to jump to any issue, space or
  action. In lists and on the board, J/K moves, X selects, and S/A/I/L/P/D change status, assignee, priority,
  labels, project and due date for one issue or the whole selection. `[` folds the sidebar.
- **My issues** shows everything assigned to you across spaces, and lists filter by status, assignee, priority
  and label, with the filters kept in the URL so you can share or bookmark them.
- **Instant edits.** Status, field and comment changes show at once and sync in the background.
- **Connect your agents over MCP.** Create an API token in Settings → API tokens and paste the ready-made snippet
  into Claude Code, Cursor or another MCP client. Agents can read an issue and its space's context doc, list,
  create and update issues, add sub-issues and comment. They act as you, inside your workspace only, and their
  changes are tagged "via MCP". Revoking a token stops it at once. See
  [Connect your agents (MCP)](README.md#connect-your-agents-mcp).
- **Fast with real data.** Lists and boards with thousands of issues load only what they show and re-render only
  the rows that change, and each page loads its own screen rather than the whole app.
- **Labels and statuses.** Add, rename, recolour and delete labels. The six default statuses (Backlog, Todo,
  In Progress, In Review, Done, Canceled) can be renamed, recoloured and reordered.
- **A Markdown editor that keeps your agents' Markdown as written.** Tables, HTML, task lists and links survive a
  round trip, and blocks you don't edit are saved exactly as they were.
- **Light and dark mode**, or follow the system setting.
- **Updates for your instance.** Your copy includes a "Sync upstream" workflow that opens a pull request in your
  repo for each new Pantry release, every Monday or when you run it. Merging the PR deploys the update; the workflow
  never merges by itself. See [Updating your instance](README.md#updating-your-instance).
- **Push to instance** (optional, off by default). If you develop in one repo and deploy from another, this
  workflow pushes `main` to the repo your instance deploys from after CI passes.
- **`GET /api/instance`**, a quick health check: your instance's name, Convex URLs, server version, the oldest Mac
  app it supports, and whether the auth secret is still missing.

[Unreleased]: https://github.com/honeynjam/pantry/compare/v0.1.50...HEAD
[0.1.50]: https://github.com/honeynjam/pantry/compare/v0.1.43...v0.1.50
[0.1.43]: https://github.com/honeynjam/pantry/compare/v0.1.42...v0.1.43
[0.1.42]: https://github.com/honeynjam/pantry/compare/v0.1.41...v0.1.42
[0.1.41]: https://github.com/honeynjam/pantry/compare/v0.1.40...v0.1.41
[0.1.40]: https://github.com/honeynjam/pantry/compare/v0.1.34...v0.1.40
[0.1.34]: https://github.com/honeynjam/pantry/compare/v0.1.33...v0.1.34
[0.1.33]: https://github.com/honeynjam/pantry/compare/v0.1.32...v0.1.33
[0.1.32]: https://github.com/honeynjam/pantry/compare/v0.1.31...v0.1.32
[0.1.31]: https://github.com/honeynjam/pantry/compare/v0.1.30...v0.1.31
[0.1.30]: https://github.com/honeynjam/pantry/compare/v0.1.21...v0.1.30
[0.1.21]: https://github.com/honeynjam/pantry/compare/v0.1.2...v0.1.21
[0.1.2]: https://github.com/honeynjam/pantry/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/honeynjam/pantry/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/honeynjam/pantry/compare/v0.0.1...v0.1.0
[0.0.1]: https://github.com/honeynjam/pantry/releases/tag/v0.0.1
