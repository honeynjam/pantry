# Spike: Pantry on this Mac, without a server (PAN-49)

Date: 31 Dec 2026. Pantry 0.1.50, convex 1.52.0, `@convex-dev/better-auth` 0.12.6, engine
`precompiled-2026-12-21-26984c6` (and `2026-11-30-e48d3c8` for upgrades), macOS 26.2 on an M1 Pro.
Everything here ran as separate tests in a scratch folder. Nothing ran inside a Tauri window, and nothing on an
Intel Mac. "The engine" is Convex's open-source `convex-local-backend`.

## Result

**It works. Build it on self-hosted Convex, without Node in the app.**

| Question | Answer |
|---|---|
| Can the app put Pantry's functions on the engine without Node? | Yes. CI saves the CLI's push request to a file, and the app sends it with three HTTP calls. 1.4 s on an empty folder, 0.7 s as an update. |
| Can agents connect without a server? | Yes. The code of `packages/mcp` runs unchanged in a Convex HTTP action. Claude Code connected with the command Settings shows. About 25 ms per call. |
| Can it open without sign-in? | Yes, with an account the app makes by itself. **Not** with the `LOCAL_MODE` flag this spec section used to describe: websites could read the workspace. |
| Can the data move to a hosted Pantry? | It should. A plain `convex import --replace-all` locks the person out. A rewritten copy worked between two engines on one Mac. Nothing ran against Convex Cloud. |
| May we ship the engine? | Yes, as we read its licence (FSL-1.1-Apache-2.0). It has to come with its terms or a link to them, and it stays FSL, not MIT. |

## Sizes and times

| What | Measured |
|---|---|
| Engine, Apple silicon | 57 MB zipped, 181 MB on disk |
| Engine, Intel (not run) | 61 MB zipped, 195 MB on disk |
| Functions file | 1.5 MB gzipped, 1.7 MB with MCP |
| Engine start, also with 5,000 issues | about 0.1 s |
| Making the account and the workspace | 0.5 s |
| Memory, idle | 90 to 280 MB, depending on what ran before |
| Data folder with 5,000 issues | 44 MB; 92 MB with 10,000 comments and 25,000 activity rows as well |

## 1. Functions without Node

In CI, from `packages/backend`, with no backend running and a made-up admin key:

```bash
CONVEX_SELF_HOSTED_URL=http://127.0.0.1:9 CONVEX_SELF_HOSTED_ADMIN_KEY='build|00' \
  npx convex deploy --typecheck disable --codegen disable --push-all-modules --write-push-request push   # writes push.json
```

The CLI prints "Deployed" even though it only wrote a file, so check the file. Blank its `adminKey`. Two builds gave
the same bytes. Fail the build if the file contains an absolute path: linked `node_modules` outside the checkout put
1,719 of them in it.

In the app, against the engine, with `Authorization: Convex <admin key>` on every call:

1. `POST /api/update_environment_variables` with `{"changes":[{"name","value"}]}`: `BETTER_AUTH_SECRET` and
   `SITE_URL`. Do this before the push. Changing a variable during a push makes it fail.
2. `POST /api/deploy2/start_push` with the file, its `adminKey` filled in.
3. `POST /api/deploy2/wait_for_schema` with `{adminKey, schemaChange, timeoutMs, dryRun: false}`, where `schemaChange`
   comes from the answer to step 2. Repeat while `type` is `inProgress`. `failed` says which rows don't fit.
4. `POST /api/deploy2/finish_push` with `{adminKey, startPush: <the whole answer to step 2>, dryRun: false, message: null}`.
5. `POST /api/action` with `{"path":"migrations:run", "args":{}, "format":"json"}`.

What to know:

- The answer to step 2 has a duplicate JSON key, which step 4 refuses. Parse it and write it out again (the last key
  wins). This worked with `jq` and Python. Rust wasn't tried.
- Nothing changes until step 4. After every failure we caused before it, `kill -9` included, the old functions kept
  working and the next push succeeded. If step 5 fails, the new functions are already live: only the copied data folder
  brings the old ones back.
- An older file on newer data is refused by schema validation, but only when the data uses something the older schema
  doesn't know. So save the functions' version next to the data and compare it before a push.
- Every push leaves about 1.6 MB on disk. Push only when the functions changed.
- **These endpoints and the `--write-push-request` flag aren't documented by Convex.** Pin the CLI and the engine
  together, and let CI replay the file on every change. If they ever go away, the fallback is Node plus the CLI in
  the app, about 120 MB more.
- Skipping versions works as long as schema changes only add. A narrowed schema is refused on rows that weren't
  migrated, and the person would be stuck on old functions. See "Narrowing" in `docs/MIGRATIONS.md`.

## 2. The engine

- Started with `--interface 127.0.0.1 --port … --site-proxy-port … --instance-name … --instance-secret …
  --local-storage <folder> --disable-beacon <file>.sqlite3`. It worked with all internet access blocked. The app should
  also pass `--redact-logs-to-client` and an empty environment (Sentry reads its address from there); we didn't try those.
- **Two engines can open one database without any warning.** Each hands out its own issue numbers: 148 keys were given
  out twice. The app needs a lock on the data folder that the engine process holds itself, because the engine keeps
  running when the app is killed. Locking a file in the app and letting the engine inherit it worked. At launch, find
  and stop a leftover engine first.
- A taken port makes it exit within 60 ms with `Address already in use`.
- Only the HTTP actions port (`--site-proxy-port`) has to stay the same, for agents. If it changes, every signed-in call
  fails with `NoAuthProvider` until the variables are sent again. An empty change list is enough.
- `kill -9` during writes lost nothing (286 confirmed writes). Losing power wasn't tested.
- The instance secret is a command-line argument, so other programs on the Mac can see it in `ps`. There's no other way
  to pass it. A copy of the data started fine with a different secret.
- Upgrades happen in place and only go forward: 30 Nov to 21 Dec worked. Convex promises nothing, recommends an
  export first, and the engine refuses databases that are too old (format 116 and older; it's 137 now). It doesn't stop
  you from going back, it only logs a warning. So: copy the folder and export with the **old** engine before replacing
  it, save the engine's version next to the data, and refuse to go back.
- Most of Convex's releases are pre-releases (97 releases in December, 2 of them normal). Pin only normal ones. The
  binary can't say which version it is.

## 3. No sign-in

The engine answers any website: it echoes the `Origin` header, allows credentials, and accepts WebSockets. With a
`LOCAL_MODE` flag that treats every caller as the owner, a page on another site read the workspace in Firefox, in an
older Edge and, over http, in Safari's engine. The same flag set on a hosted Pantry by mistake would open it to anyone.

What works instead: on first start the app signs up one account itself, with a random password it keeps in the Keychain,
and signs in silently. That's the same code path as a hosted server, needed no change in the backend, and the same
pages got `UNAUTHENTICATED`.

- `SITE_URL` must be http: `http://127.0.0.1:<port>`. `tauri://localhost` makes every sign-in call fail.
- Make the account and the workspace in one go, right after the first push. Until there's a workspace, any program on the
  Mac could sign up and own it.
- The admin key stays in Rust. It can replace the functions and read or wipe everything, so it never goes to the window.
- Nothing protects against other programs running as the same person: they can read the files too. Other accounts on the
  same Mac can probably get in as well, because `ps` shows them the engine's secret. The docs should say both.
- Current Chrome blocked the page (it asks for permission first). Don't rely on the browser.

## 4. Agents

`local-mode/mcp-http-action.ts` is the code that ran. What changed from `apps/web/app/api/mcp/route.ts`:

- `ctx.runQuery` and `ctx.runMutation` instead of the HTTP client. `after()` doesn't exist, so the last-used write is awaited.
- Load it with `await import()` inside the action. A normal import made every HTTP route slower, sign-in too (15 to 23 ms).
- `POST /api/chef/work` works the same way, at the same path.
- `packages/mcp` imports `packages/backend`, so the backend can't import it back: Turborepo refuses the cycle. The code
  has to move into `packages/backend`.
- Not in that file yet: `maxSubscriptions: 0` on the handler, or new clients hold a stream open for nothing. And the 503
  that `route.ts` gives when the database can't be reached. Without it agents get a 401 and may throw away a good sign-in.
- The port ends up in agents' settings, chef commands and token file names, so it has to stay the same. Not 3210 or 3211
  (Convex's own defaults) and below 49152 (macOS hands out the ones above). Never switch without saying so.
- Links in tool results point to `http://127.0.0.1:<port>/issues/PAN-1`, where no page is served.
- The Claude app and ChatGPT connect from the internet, so they can't reach a Pantry on this Mac.

## 5. Moving to a hosted Pantry

`convex export` and `convex import --replace-all` copy every row exactly, ids and dates included. But onto a server that
was just set up:

- the account made there is gone;
- signing in with the imported account answers 200 and then fails, because the auth component's signing key is
  encrypted with the other server's secret;
- signing up to claim the workspace is refused: sign-up is invite-only once there's a member.

Two ways that avoid this:

- **A rewritten snapshot.** `local-mode/move.py` is the script that ran: it leaves out the auth component, the `oauth*`
  tables, `invites` and `chefPolls`, points the owner at the account on the new server, and imports over plain HTTP with
  mode `replace` (never `replaceAll`). All ids and dates were kept. The person has to paste a Convex deploy key.
- **Through the app (proposed).** Sign in to the new server and copy through owner-only functions into an empty
  workspace. No deploy key. Not built yet. Functions can't set `_creationTime`, so it needs a `createdAt` field first.

An export works over HTTP too, while the engine runs: `POST /api/export/request/zip?includeStorage=false`, wait for the
query `_system/cli/exports:getLatest`, then `GET /api/export/zip/<timestamp>` (addresses from the CLI's source).

API and chef tokens kept working after a move, since only their hash is stored. Pantry's own JSON export can't be read
back in today, and it leaves out chef stations, some settings and tokens.

The same problem hits anyone who restores a Convex backup into a new hosted Pantry with a new `BETTER_AUTH_SECRET`:
sign-in works, the workspace never loads. Emptying the auth component's `jwks` table fixes it.

## 6. Signing

- Under the hardened runtime, which Apple's check requires, the engine crashes at start unless it's signed with
  `com.apple.security.cs.allow-jit`. With only that, it ran and answered queries.
- Convex's Mac binaries have no Developer ID signature, so we have to sign the copy we hand out.
- Tauri signs programs listed as `externalBin`, not plain resources, and always with the app's own entitlements.
- Tauri's updater downloads the whole app every time. With the engine inside that's about 66 MB per update instead of 8
  (measured on FleetDeck, another Tauri app that ships this engine).

## Not tested

- The whole flow inside a Tauri app: Rust sending the push, the engine as a child process, real screens on the hidden
  account, and stop, copy, swap, start, push and migrate as one update.
- Convex Cloud as the target of a move, and the move through owner-only functions.
- Codex, Cursor and a chef's whole loop against the engine. Claude Code only connected; the tools were called by a script.
- Intel, sleep and wake, a full disk, losing power, real signing and notarization.
- Losing the Keychain entry (new Mac, restored backup).
