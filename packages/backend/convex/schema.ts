import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { avatarValidator } from "./lib/avatar";

export const via = v.union(v.literal("app"), v.literal("mcp"));
/**
 * Activity rows and comments can also come from an import (Settings → Import and Export): the
 * `created` row of an imported issue, and comments brought over from the source (Jira).
 */
export const activityVia = v.union(v.literal("app"), v.literal("mcp"), v.literal("import"));
/** Where imported rows came from: the CSV export of each source, or any other CSV ("csv"). */
export const importSource = v.union(
  v.literal("linear"),
  v.literal("asana"),
  v.literal("shortcut"),
  v.literal("jira"),
  v.literal("csv"),
);
export const category = v.union(
  v.literal("backlog"),
  v.literal("unstarted"),
  v.literal("started"),
  v.literal("review"),
  v.literal("done"),
  v.literal("canceled"),
);
// 0 none, 1 urgent, 2 high, 3 medium, 4 low (Linear's order)
export const priority = v.union(
  v.literal(0),
  v.literal(1),
  v.literal(2),
  v.literal(3),
  v.literal(4),
);
export const spaceKind = v.union(v.literal("product"), v.literal("client"));
/** What the workspace works on (onboarding step 1): the UI's words and defaults follow it. */
export const workspaceMode = v.union(v.literal("product"), v.literal("client"), v.literal("both"));

/** Whether a chef does issues or checks finished ones. A run (one claim) is of the same kind. */
export const chefWork = v.union(v.literal("work"), v.literal("review"));

/**
 * What makes a member a chef (spec "Chefs"): an agent with a name, a job and limits. It runs outside
 * the app and signs in with its own API token; it never signs in to the app itself.
 */
export const chefProfile = v.object({
  job: v.string(), // free text: "Dev chef", "Marketing"
  does: chefWork,
  avatar: avatarValidator, // the mascot; the app picks the eyes from what the chef is doing
  ownerId: v.id("members"), // the person it belongs to: questions and reviews go to them
  limit: v.number(), // how many issues it may be working on at once
  pausedAt: v.optional(v.number()), // finishes what it has, takes nothing new
  retiredAt: v.optional(v.number()), // gone from pickers; its name stays on what it did
});

/**
 * A run's life: `running` → (`waiting` on a decision → `answered`) → `finished`. `givenBack` is a chef
 * handing the issue back unfinished: it stays on the issue until a person looks. `released` is a run a
 * person ended, or a given-back one they dealt with.
 */
export const runState = v.union(
  v.literal("running"),
  v.literal("waiting"),
  v.literal("answered"),
  v.literal("finished"),
  v.literal("givenBack"),
  v.literal("released"),
);
/** The run states an issue carries (`issues.run`): somebody has it, or it needs a person. */
export const issueRunState = v.union(
  v.literal("running"),
  v.literal("waiting"),
  v.literal("answered"),
  v.literal("givenBack"),
);
/**
 * Who merges a working chef's finished work into the main branch: a person (the default, also when
 * missing), the chef once a person approved it, or the chef on its own judgement.
 */
export const mergeRule = v.union(v.literal("person"), v.literal("approved"), v.literal("chef"));
/** Agent review on an issue: `accepted` is the person's own OK. Missing = not reviewed by an agent. */
export const reviewState = v.union(
  v.literal("waiting"),
  v.literal("changes"),
  v.literal("approved"),
  v.literal("accepted"),
);

/*
 * TRANSITIONAL SCHEMA (the Spaces release). Until every instance has run `migrations:run`, the
 * tables below also accept M2 rows, so `convex deploy` validates against existing data:
 *   - `projects` holds both M2 "projects" (which are now spaces: key + counter) and new
 *     workstreams (spaceId + sortOrder);
 *   - `issues.spaceId` is optional (M2 issues point at their M2 project through `projectId`);
 *   - `docs` accepts the M2 `project_context` kind and its `projectId`.
 * A later release narrows these back (docs/MIGRATIONS.md); `migrations:assertMigrated` guards it.
 */

/** An M2 project: what is now a space. Only `migrations:run` reads these; it moves and deletes them. */
export const legacyProjectFields = {
  workspaceId: v.id("workspaces"),
  name: v.string(),
  key: v.string(),
  nextIssueNumber: v.number(),
  archivedAt: v.optional(v.number()),
};

/** A project: an optional workstream inside a space ("LinkedIn", "Launch"). */
export const projectFields = {
  workspaceId: v.id("workspaces"),
  spaceId: v.id("spaces"),
  name: v.string(), // unique per space among active projects, ignoring case
  color: v.optional(v.string()),
  sortOrder: v.number(),
  archivedAt: v.optional(v.number()),
};

export default defineSchema({
  workspaces: defineTable({
    name: v.string(),
    slug: v.string(),
    createdBy: v.string(),
    mode: v.optional(workspaceMode), // "product" when missing (workspaces from before onboarding)
    chefs: v.optional(v.boolean()), // whether the workspace uses chefs; off when missing
    iconUrl: v.optional(v.string()), // https image from the owner's website (setup suggests it); letter mark when missing
  }).index("by_slug", ["slug"]),

  members: defineTable({
    workspaceId: v.id("workspaces"),
    // Better Auth user id (lives in the component, so a string). Every person has one; chefs don't.
    userId: v.optional(v.string()),
    displayName: v.string(),
    avatarUrl: v.optional(v.string()),
    role: v.union(v.literal("owner"), v.literal("member")),
    onboardedAt: v.optional(v.number()), // when they finished (or skipped) onboarding; missing = not yet
    chef: v.optional(chefProfile), // set on agents ("chefs"), never on people
  })
    // Kept next to by_workspace_and_user (spec §10b): lists members in join order.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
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
    avatar: v.optional(avatarValidator), // the app shows its colour; unset: seeded from the key
    reviewRounds: v.optional(v.number()), // agent review rounds before a person decides; 2 when missing
  })
    // Kept next to by_workspace_and_key (spec §10b): lists spaces in creation order.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_and_key", ["workspaceId", "key"]),

  // Workstreams inside a space; an issue is in at most one. TRANSITIONAL: also M2 projects (above).
  projects: defineTable(v.union(v.object(projectFields), v.object(legacyProjectFields)))
    // Finds a workspace's M2 rows (the "upgrade in progress" check).
    .index("by_workspace", ["workspaceId"])
    // Kept next to by_space_and_name (spec §10b): a space's projects, sorted by sortOrder in code.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_space", ["spaceId"])
    .index("by_space_and_name", ["spaceId", "name"]),

  statuses: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    category, // fixed after creation; name, colour and order are editable
    order: v.number(),
    color: v.string(),
  }).index("by_workspace_and_order", ["workspaceId", "order"]),

  labels: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    color: v.string(),
  }).index("by_workspace", ["workspaceId"]),

  issues: defineTable({
    workspaceId: v.id("workspaces"),
    // TRANSITIONAL: optional only so M2 issues validate; every issue gets one from migrations:run.
    spaceId: v.optional(v.id("spaces")),
    // A workstream in the issue's space. On an M2 issue (no spaceId) it's the M2 project instead.
    projectId: v.optional(v.id("projects")),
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
    // Small copies of what `runs` and `decisions` say, so lists and boards never read those tables.
    // Written only through convex/lib/runs.ts and convex/lib/decisions.ts.
    run: v.optional(
      v.object({
        id: v.id("runs"),
        chefId: v.id("members"),
        kind: chefWork,
        state: issueRunState,
      }),
    ),
    openDecisions: v.optional(v.number()), // missing = none
    review: v.optional(
      v.object({
        state: reviewState,
        round: v.number(),
        byId: v.id("members"), // who said so last
        // The OK included letting its chef merge it. An older OK never turns into one when the setting changes.
        merge: v.optional(v.boolean()),
      }),
    ),
  })
    .index("by_space_and_status", ["spaceId", "statusId", "sortOrder"])
    // Recently done/canceled issues of a column without reading the old ones (issues.listBySpace).
    .index("by_space_status_and_completed", ["spaceId", "statusId", "completedAt"])
    .index("by_project", ["projectId"])
    .index("by_assignee_and_category", ["assigneeId", "statusCategory"])
    .index("by_parent", ["parentId"])
    .index("by_workspace_and_key", ["workspaceId", "key"])
    .index("by_workspace_and_updated", ["workspaceId", "updatedAt"])
    // MCP list_issues: newest first inside one space, or one assignee's.
    .index("by_space_and_updated", ["spaceId", "updatedAt"])
    .index("by_assignee_and_updated", ["assigneeId", "updatedAt"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["workspaceId", "spaceId", "projectId"],
    }),

  comments: defineTable({
    issueId: v.id("issues"),
    authorId: v.id("members"),
    body: v.string(),
    via: activityVia,
    editedAt: v.optional(v.number()),
  }).index("by_issue", ["issueId"]),

  activity: defineTable({
    workspaceId: v.id("workspaces"),
    issueId: v.id("issues"),
    actorId: v.optional(v.id("members")),
    type: v.union(
      v.literal("created"),
      v.literal("status_changed"),
      v.literal("priority_changed"),
      v.literal("assigned"),
      v.literal("labels_changed"),
      v.literal("commented"),
      v.literal("title_changed"),
      v.literal("description_changed"),
      v.literal("parent_changed"),
      v.literal("due_date_changed"),
      v.literal("project_changed"),
      // Chefs and decisions. `to` holds what was said, shortened.
      v.literal("claimed"), // to: "work" or "review"
      v.literal("released"), // a chef gave it back (to: why), or a person took it back
      v.literal("requeued"), // a person let chefs try again
      v.literal("reviewed"), // from: the round; to: "approved", "changes" or "accepted"
      v.literal("decision_asked"),
      v.literal("decision_answered"), // from: the question; to: the answer
      v.literal("decision_withdrawn"),
    ),
    from: v.optional(v.string()),
    to: v.optional(v.string()),
    // "import": written by an importer; a `created` row's `from` names the source ("Linear").
    via: activityVia,
  })
    .index("by_issue", ["issueId"])
    .index("by_workspace", ["workspaceId"]),

  // Where a chef works: one row per space (its "station"). Only people write these, in the app.
  chefStations: defineTable({
    workspaceId: v.id("workspaces"),
    chefId: v.id("members"),
    spaceId: v.id("spaces"),
    // What a working chef may pick up. A reviewing chef always takes from In Review.
    statusId: v.id("statuses"),
    allLabelIds: v.array(v.id("labels")), // the issue has every one of these…
    anyLabelIds: v.array(v.id("labels")), // …and at least one of these (when there are any)
    brief: v.string(), // markdown, read with the space's context doc
    alwaysAsk: v.string(), // what it must raise as a decision ("pricing, copy")
    merging: v.optional(mergeRule), // working chefs; missing = a person merges
  })
    .index("by_chef", ["chefId"])
    .index("by_space", ["spaceId"])
    .index("by_workspace", ["workspaceId"]),

  // One claim of an issue by a chef: what it's doing, where, and how it ended.
  runs: defineTable({
    workspaceId: v.id("workspaces"),
    issueId: v.id("issues"),
    chefId: v.id("members"),
    kind: chefWork,
    state: runState,
    updatedAt: v.number(), // the chef's last sign of life; old = stalled
    endedAt: v.optional(v.number()),
    // Where the issue goes when the chef gives it back.
    previousStatusId: v.optional(v.id("statuses")),
    previousAssigneeId: v.optional(v.id("members")),
    // Filled in by the agent. Plain text and URLs: nothing is read from GitHub.
    thread: v.optional(v.string()),
    branch: v.optional(v.string()),
    previewUrl: v.optional(v.string()),
    links: v.optional(v.array(v.object({ label: v.string(), url: v.string() }))),
    note: v.optional(v.string()), // the latest one-line progress note
    summary: v.optional(v.string()), // markdown: the handover, the review notes, or why it was given back
    verdict: v.optional(v.union(v.literal("approved"), v.literal("changes"))), // review runs
    round: v.optional(v.number()), // review runs
    merging: v.optional(v.boolean()), // this claim is only to merge what was approved
    merged: v.optional(v.boolean()), // the chef says it merged the work itself
  })
    .index("by_issue", ["issueId"])
    // Kept next to by_chef_and_state: a chef's latest runs, newest first.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_chef", ["chefId"])
    .index("by_chef_and_state", ["chefId", "state"]),

  // A question on an issue that waits for a person. Works with or without chefs.
  decisions: defineTable({
    workspaceId: v.id("workspaces"),
    issueId: v.id("issues"),
    askedById: v.id("members"),
    via,
    forId: v.id("members"), // the person it's for (anyone in the workspace can answer)
    question: v.string(), // markdown
    options: v.array(v.object({ label: v.string(), detail: v.optional(v.string()) })),
    recommended: v.optional(v.number()), // index into options
    state: v.union(v.literal("open"), v.literal("answered"), v.literal("withdrawn")),
    optionIndex: v.optional(v.number()), // the option picked, if one was
    answer: v.optional(v.string()), // what the person wrote, if anything
    closedById: v.optional(v.id("members")),
    closedAt: v.optional(v.number()),
  })
    .index("by_issue", ["issueId"])
    .index("by_person_and_state", ["forId", "state"]),

  // What an import made from which outside record, so importing the same file again finds it instead
  // of duplicating (convex/imports.ts). `externalId`: an issue's UUID, `project:<id>:<team>` for a
  // project in one team's space, `team:<name>` for a team's space.
  importLinks: defineTable({
    workspaceId: v.id("workspaces"),
    source: importSource,
    externalId: v.string(),
    target: v.union(v.id("issues"), v.id("projects"), v.id("spaces")),
  }).index("by_workspace_source_and_external", ["workspaceId", "source", "externalId"]),

  docs: defineTable({
    workspaceId: v.id("workspaces"),
    spaceId: v.optional(v.id("spaces")),
    // TRANSITIONAL: "project_context" and `projectId` are M2 rows that migrations:run rewrites.
    kind: v.union(v.literal("space_context"), v.literal("project_context")), // widen to "doc" later
    projectId: v.optional(v.id("projects")),
    title: v.string(),
    body: v.string(),
    updatedBy: v.id("members"),
    updatedAt: v.number(),
  })
    .index("by_space_and_kind", ["spaceId", "kind"])
    // TRANSITIONAL: finds M2 docs still pointing at an M2 project (migrations:run).
    .index("by_project", ["projectId"]),

  apiTokens: defineTable({
    userId: v.string(), // the person who made it
    workspaceId: v.id("workspaces"),
    memberId: v.id("members"), // who it acts as: that person, or a chef
    name: v.string(),
    tokenPrefix: v.string(), // first 8 chars, e.g. "pan_x7Kq", shown in the UI
    tokenHash: v.string(), // SHA-256 hex
    lastUsedAt: v.optional(v.number()),
    // A chef's token: when its agent last called check_in. `lastUsedAt` also moves when an agent only connects,
    // so this is the one that says the chef really runs. A new token starts without it.
    checkedInAt: v.optional(v.number()),
    // Until 0.1.43 the signs of life of a chef's loop. Now in `chefPolls`; read only through `lastPoll`.
    polledAt: v.optional(v.number()),
    wokeAt: v.optional(v.number()),
    wokeFor: v.optional(v.string()),
    looksAt: v.optional(v.number()),
    failingSince: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    // Set on the access token of an OAuth connection (Claude, ChatGPT…): which connection it belongs
    // to and when it stops working. Personal API tokens have neither and never expire.
    grantId: v.optional(v.id("oauthGrants")),
    expiresAt: v.optional(v.number()),
  })
    .index("by_token_hash", ["tokenHash"])
    .index("by_user", ["userId"])
    .index("by_member", ["memberId"]),

  /**
   * What the loop that starts a chef's agent says (POST /api/chef/work), one row per token. Not on the token:
   * it's written up to 20 times an hour while the chef waits, and everything that reads the token would run again.
   */
  chefPolls: defineTable({
    tokenId: v.id("apiTokens"),
    polledAt: v.number(), // when it last asked whether there's work
    // When, and for what, it was last told to start the agent.
    wokeAt: v.optional(v.number()),
    wokeFor: v.optional(v.string()),
    // Told there's nothing: when it asks again. Missing while the agent is at work.
    looksAt: v.optional(v.number()),
    // The first time it was told so without the agent checking in since: it starts, but can't work.
    failingSince: v.optional(v.number()),
  }).index("by_token", ["tokenId"]),

  // MCP authorization (OAuth 2.1), convex/oauth.ts. No plain secrets: codes and tokens are SHA-256.

  /** Apps that can ask to connect: registered (RFC 7591) or a cached Client ID Metadata Document. */
  oauthClients: defineTable({
    clientId: v.string(), // our random id (registered) or the metadata document's https URL
    kind: v.union(v.literal("registered"), v.literal("metadata_document")),
    name: v.string(), // self-reported by the app
    redirectUris: v.array(v.string()),
    clientUri: v.optional(v.string()),
    logoUri: v.optional(v.string()),
    cacheUntil: v.optional(v.number()), // metadata documents: refetch after this
    usedAt: v.optional(v.number()), // first time someone allowed it; unused registrations expire
  })
    .index("by_client_id", ["clientId"])
    .index("by_kind_and_used", ["kind", "usedAt"]),

  /** An authorization request waiting on the consent screen (between /authorize and Allow). */
  oauthRequests: defineTable({
    requestId: v.string(), // random, in the consent screen's URL; not a credential
    clientId: v.string(),
    redirectUri: v.string(),
    state: v.optional(v.string()),
    codeChallenge: v.string(), // PKCE S256
    resource: v.string(), // RFC 8707: this instance's /api/mcp
    scope: v.optional(v.string()),
    issuer: v.string(),
    expiresAt: v.number(),
  })
    .index("by_request_id", ["requestId"])
    .index("by_expires", ["expiresAt"]),

  /** Authorization codes: single use, short-lived, kept until expiry to catch replays. */
  oauthCodes: defineTable({
    codeHash: v.string(),
    clientId: v.string(),
    redirectUri: v.string(),
    codeChallenge: v.string(),
    resource: v.string(),
    scope: v.optional(v.string()),
    userId: v.string(),
    workspaceId: v.id("workspaces"),
    memberId: v.id("members"),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
    grantId: v.optional(v.id("oauthGrants")), // the connection the code was exchanged for
  })
    .index("by_code_hash", ["codeHash"])
    .index("by_expires", ["expiresAt"]),

  /** A connected app (Settings → API tokens → Connected apps): one refresh token and one access token. */
  oauthGrants: defineTable({
    clientId: v.string(),
    clientName: v.string(),
    clientKind: v.union(v.literal("registered"), v.literal("metadata_document")),
    redirectUri: v.string(),
    userId: v.string(),
    workspaceId: v.id("workspaces"),
    memberId: v.id("members"),
    resource: v.string(),
    scope: v.optional(v.string()),
    tokenId: v.optional(v.id("apiTokens")), // the current access token
    refreshHash: v.string(),
    refreshExpiresAt: v.number(),
    previousRefreshHash: v.optional(v.string()), // honoured for REFRESH_REUSE_GRACE_MS after rotating
    rotatedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
  })
    .index("by_refresh_hash", ["refreshHash"])
    .index("by_previous_refresh_hash", ["previousRefreshHash"])
    .index("by_user", ["userId"]),
});
