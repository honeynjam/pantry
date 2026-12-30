import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Actor } from "./lib/activity";
import {
  findToken,
  noteTokenUse,
  requireChefToken,
  requireChefToWrite,
  requireToken,
  requireTokenToWrite,
} from "./lib/auth";
import { chefRules } from "./lib/chefRules";
import {
  checkOwnLabels,
  lastPoll,
  markAgentRuns,
  peopleOnly,
  requireOwnSpace,
  savePoll,
} from "./lib/chefs";
import { addComment as insertComment } from "./lib/comments";
import { DEFAULT_STATUSES } from "./lib/defaults";
import {
  answerText,
  askDecision as insertDecision,
  decisionsOf,
  withdrawDecision as closeDecision,
} from "./lib/decisions";
import { fail } from "./lib/errors";
import {
  changeStatus,
  createIssue as insertIssue,
  deleteIssue as removeIssue,
  updateIssue as applyUpdate,
} from "./lib/issues";
import { isProject, issueSpaceId, type Project } from "./lib/model";
import {
  resolveAssignee,
  resolveLabelsByName,
  resolveStatusByName,
  workspaceLabels,
  workspaceMembers,
  workspaceStatuses,
} from "./lib/names";
import {
  archivedProjects,
  archiveProject as archiveProjectRow,
  createLabel as insertLabel,
  createProject as insertProject,
  createSpace as insertSpace,
  modeOf,
  reorderStatuses as applyStatusOrder,
  restoreProject,
  saveSpaceContext,
  updateProject as applyProjectUpdate,
  updateSpace as applySpaceUpdate,
  updateStatus as applyStatusUpdate,
} from "./lib/organise";
import { priorityName } from "./lib/priority";
import {
  isActiveChef,
  isChef,
  isPerson,
  isStaleRun,
  isTerminal,
  reviewRoundsOf,
  WAKE_RETRY_MS,
  type Chef,
} from "./lib/rules";
import {
  chefDesk,
  chefQueue,
  chefSteps,
  claim,
  giveBack,
  giveVerdict,
  handOver as finishRun,
  lastBranch,
  mergePlan,
  movedSince,
  updateRun as patchRun,
  type Step,
} from "./lib/runs";
import { searchIssues as findIssues } from "./lib/search";
import {
  activeProjects,
  getSpace,
  nameKey,
  resolveProjectByName,
  resolveSpaceByKey,
} from "./lib/spaces";
import { stamp } from "./lib/tokens";
import { checkPaletteColor, PALETTE } from "./lib/validate";
import { category, priority, spaceKind } from "./schema";

/**
 * The MCP surface (spec §6, §10b "MCP tools"): one public function per tool, called by
 * `packages/mcp` over ConvexHttpClient with the caller's plain API token. Every function calls
 * `requireToken` first (or `requireTokenToWrite`, or their chef halves) and resolves spaces, projects,
 * issues, statuses, labels and members inside the token's workspace only ("not found" otherwise). Writes
 * go through the same helpers as the app, with `via: "mcp"`, so the app shows them under the token's
 * owner, tagged "via MCP".
 *
 * An agent waits for one trip per tool, so nobody asks about the token first: a tool takes `caller`, hands
 * `resource` to `requireToken`, and gives a read back through `stamp`.
 *
 * Results are plain JSON for agents: names instead of ids, ISO times. The adapter adds URLs.
 */

/**
 * Who calls a tool, and at which address: an app's token (Claude, ChatGPT…) is only good at the one it was
 * made for. Optional, because a web app up to 0.1.43 doesn't send it and checks that itself.
 */
const caller = { token: v.string(), resource: v.optional(v.string()) };

const asMcp = (member: Doc<"members">): Actor => ({ member, via: "mcp" });
const iso = (time: number) => new Date(time).toISOString();

export const LIST_LIMIT = 50;
export const MAX_LIST_LIMIT = 100;
const MAX_COMMENTS = 50;

// ---------------------------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------------------------

/**
 * Who a token acts as, or null when it's unknown, revoked or expired (the route answers 401). For
 * requests that don't run a tool, or run one that never got here. The same for a personal API token and
 * an OAuth access token (convex/oauth.ts). Returns `lastUsedAt` so the route can call `touchToken` only
 * when it's stale, and an OAuth token's `expiresAt` and `resource` so the route can check them itself.
 */
export const verifyToken = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const owner = await findToken(ctx, token);
    if (!owner) return null;
    const { apiToken, member, grant } = owner;
    return {
      tokenId: apiToken._id,
      memberId: member._id,
      workspaceId: member.workspaceId,
      userId: apiToken.userId,
      displayName: member.displayName,
      isChef: isChef(member),
      lastUsedAt: apiToken.lastUsedAt ?? null,
      expiresAt: apiToken.expiresAt ?? null,
      resource: grant?.resource ?? null,
    };
  },
});

/** Records use of a token that only read something (`noteTokenUse`). Returns whether it wrote. */
export const touchToken = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const owner = await findToken(ctx, token);
    return owner ? await noteTokenUse(ctx, owner.apiToken) : false;
  },
});

// ---------------------------------------------------------------------------------------------
// Reading issues as agents see them
// ---------------------------------------------------------------------------------------------

async function issueByKey(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  key: string,
): Promise<Doc<"issues">> {
  const upper = key.trim().toUpperCase();
  const issue = await ctx.db
    .query("issues")
    .withIndex("by_workspace_and_key", (q) => q.eq("workspaceId", workspaceId).eq("key", upper))
    .first();
  if (!issue) return fail("NOT_FOUND", `No issue ${upper} in this workspace.`);
  return issue;
}

/** An issue the caller may change: any for a person, one in its own spaces for a chef. */
async function writableIssue(ctx: QueryCtx, me: Doc<"members">, key: string) {
  const issue = await issueByKey(ctx, me.workspaceId, key);
  // An issue it already has, it can always finish, even if the space was taken off it since.
  if (isChef(me) && issue.run?.chefId !== me._id)
    await requireOwnSpace(ctx, me, { _id: issueSpaceId(issue), key: issue.key.split("-")[0]! });
  return issue;
}

/** Names for ids, loaded once per call: statuses, labels, members and spaces are small tables. */
async function namer(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const [statuses, labels, members, spaces] = await Promise.all([
    workspaceStatuses(ctx, workspaceId),
    workspaceLabels(ctx, workspaceId),
    workspaceMembers(ctx, workspaceId),
    ctx.db
      .query("spaces")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect(),
  ]);
  const byId = <T extends { _id: string }>(rows: T[]) => new Map(rows.map((row) => [row._id, row]));
  const statusMap = byId(statuses);
  const labelMap = byId(labels);
  const memberMap = byId(members);
  const spaceMap = byId(spaces);
  const projectNames = new Map<Id<"projects">, string | null>();
  const parentKeys = new Map<Id<"issues">, string | null>();

  async function projectName(issue: Doc<"issues">) {
    // On an unmigrated M2 issue, projectId still means its M2 project (now a space), not a workstream.
    if (!issue.projectId || !issue.spaceId) return null;
    if (!projectNames.has(issue.projectId)) {
      const project = await ctx.db.get("projects", issue.projectId);
      projectNames.set(issue.projectId, project && isProject(project) ? project.name : null);
    }
    return projectNames.get(issue.projectId) ?? null;
  }

  async function parentKey(issue: Doc<"issues">) {
    if (!issue.parentId) return null;
    if (!parentKeys.has(issue.parentId)) {
      const parent = await ctx.db.get("issues", issue.parentId);
      parentKeys.set(issue.parentId, parent?.key ?? null);
    }
    return parentKeys.get(issue.parentId) ?? null;
  }

  const member = (id: Id<"members"> | undefined) =>
    id ? (memberMap.get(id)?.displayName ?? null) : null;

  /** One issue as a list row. */
  async function row(issue: Doc<"issues">) {
    const status = statusMap.get(issue.statusId);
    return {
      key: issue.key,
      title: issue.title,
      space: issue.spaceId ? (spaceMap.get(issue.spaceId)?.key ?? null) : null,
      project: await projectName(issue),
      status: status?.name ?? null,
      category: issue.statusCategory,
      priority: priorityName(issue.priority),
      assignee: member(issue.assigneeId),
      labels: issue.labelIds.flatMap((id) => labelMap.get(id)?.name ?? []),
      parent: await parentKey(issue),
      dueDate: issue.dueDate ?? null,
      updatedAt: iso(issue.updatedAt),
      // Only when there's something to say, so most rows stay as short as they were.
      ...(issue.openDecisions ? { openDecisions: issue.openDecisions } : {}),
      ...(issue.run
        ? {
            chef: { name: member(issue.run.chefId), doing: issue.run.kind, state: issue.run.state },
          }
        : {}),
      ...(issue.review
        ? {
            agentReview: {
              state: issue.review.state,
              round: issue.review.round,
              by: member(issue.review.byId),
            },
          }
        : {}),
    };
  }

  return { row, member, status: (id: Id<"statuses">) => statusMap.get(id)?.name ?? null };
}

// ---------------------------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------------------------

const MAX_RUNS = 10;

/** A question as agents see it: names instead of ids, the answer as text. */
const decisionRow = (
  decision: Doc<"decisions">,
  member: (id: Id<"members"> | undefined) => string | null,
) => ({
  id: decision._id,
  state: decision.state,
  question: decision.question,
  ...(decision.options.length ? { options: decision.options.map((option) => option.label) } : {}),
  ...(decision.recommended !== undefined
    ? { recommended: decision.options[decision.recommended]?.label }
    : {}),
  askedBy: member(decision.askedById),
  for: member(decision.forId),
  askedAt: iso(decision._creationTime),
  ...(decision.state === "answered"
    ? {
        answer: answerText(decision),
        answeredBy: member(decision.closedById),
        answeredAt: iso(decision.closedAt ?? decision._creationTime),
      }
    : {}),
});

const runRow = (run: Doc<"runs">, member: (id: Id<"members"> | undefined) => string | null) => ({
  chef: member(run.chefId),
  doing: run.kind,
  state: run.state,
  startedAt: iso(run._creationTime),
  updatedAt: iso(run.updatedAt),
  ...(run.endedAt !== undefined ? { endedAt: iso(run.endedAt) } : {}),
  ...(run.thread ? { thread: run.thread } : {}),
  ...(run.branch ? { branch: run.branch } : {}),
  ...(run.previewUrl ? { previewUrl: run.previewUrl } : {}),
  ...(run.links?.length ? { links: run.links } : {}),
  ...(run.note ? { note: run.note } : {}),
  ...(run.verdict ? { verdict: run.verdict, round: run.round } : {}),
  ...(run.merged ? { merged: true } : {}),
  ...(run.summary ? { summary: run.summary } : {}),
});

/** An issue whole: its sub-issues, its last 50 comments, its decisions and its last runs. */
async function issueDetail(ctx: QueryCtx, me: Doc<"members">, issue: Doc<"issues">) {
  const names = await namer(ctx, me.workspaceId);
  const [subIssues, comments, decisions, runs] = await Promise.all([
    ctx.db
      .query("issues")
      .withIndex("by_parent", (q) => q.eq("parentId", issue._id))
      .collect(),
    ctx.db
      .query("comments")
      .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
      .order("desc")
      .take(MAX_COMMENTS),
    decisionsOf(ctx, issue._id),
    ctx.db
      .query("runs")
      .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
      .order("desc")
      .take(MAX_RUNS),
  ]);
  const asked = decisions.filter((row) => row.state !== "withdrawn");
  return {
    ...(await names.row(issue)),
    description: issue.description,
    creator: names.member(issue.creatorId),
    createdAt: iso(issue._creationTime),
    completedAt: issue.completedAt !== undefined ? iso(issue.completedAt) : null,
    subIssues: subIssues
      .sort((a, b) => a.number - b.number)
      .map((sub) => ({
        key: sub.key,
        title: sub.title,
        status: names.status(sub.statusId),
        category: sub.statusCategory,
      })),
    comments: comments.reverse().map((comment) => ({
      id: comment._id,
      author: names.member(comment.authorId),
      body: comment.body,
      via: comment.via,
      createdAt: iso(comment._creationTime),
      ...(comment.editedAt !== undefined ? { editedAt: iso(comment.editedAt) } : {}),
    })),
    ...(asked.length ? { decisions: asked.map((row) => decisionRow(row, names.member)) } : {}),
    // Oldest first, like the comments: the last one is the current or latest attempt.
    ...(runs.length ? { runs: runs.reverse().map((run) => runRow(run, names.member)) } : {}),
  };
}

/** A space as an agent reads it before it starts: its projects and its context doc. */
async function spaceContext(ctx: QueryCtx, space: Doc<"spaces">) {
  const [projects, doc] = await Promise.all([
    activeProjects(ctx, space._id),
    ctx.db
      .query("docs")
      .withIndex("by_space_and_kind", (q) => q.eq("spaceId", space._id).eq("kind", "space_context"))
      .first(),
  ]);
  const editor = doc ? await ctx.db.get("members", doc.updatedBy) : null;
  return {
    space: { key: space.key, name: space.name, kind: space.kind ?? "product" },
    projects: projects.map((project) => project.name),
    context: doc?.body ?? "",
    updatedAt: doc ? iso(doc.updatedAt) : null,
    updatedBy: editor?.displayName ?? null,
  };
}

/** `get_issue`: the issue as `issueDetail` puts it. */
export const getIssue = query({
  args: { ...caller, key: v.string() },
  handler: async (ctx, { token, resource, key }) => {
    const { member: me, apiToken } = await requireToken(ctx, token, resource);
    const issue = await issueByKey(ctx, me.workspaceId, key);
    return stamp(await issueDetail(ctx, me, issue), apiToken, resource);
  },
});

/** `get_space_context`: the space, its projects and its context doc (agents read it first). */
export const getSpaceContext = query({
  args: { ...caller, space: v.string() },
  handler: async (ctx, { token, resource, space: key }) => {
    const { member: me, apiToken } = await requireToken(ctx, token, resource);
    const space = await resolveSpaceByKey(ctx, me.workspaceId, key);
    return stamp(await spaceContext(ctx, space), apiToken, resource);
  },
});

/** `list_issues`: newest first, filtered by space, project, status, category, assignee, label, priority. */
export const listIssues = query({
  args: {
    ...caller,
    space: v.optional(v.string()),
    project: v.optional(v.string()),
    status: v.optional(v.string()),
    category: v.optional(category),
    assignee: v.optional(v.string()),
    label: v.optional(v.string()),
    priority: v.optional(priority),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { member: me, apiToken } = await requireToken(ctx, args.token, args.resource);
    const workspaceId = me.workspaceId;
    if (args.project !== undefined && args.space === undefined) {
      fail("INVALID_INPUT", "Projects are found by name inside one space: give `space` too.");
    }
    const space =
      args.space !== undefined ? await resolveSpaceByKey(ctx, workspaceId, args.space) : null;
    const project =
      space && args.project !== undefined
        ? await resolveProjectByName(ctx, space, args.project)
        : undefined;
    const status =
      args.status !== undefined ? await resolveStatusByName(ctx, workspaceId, args.status) : null;
    const assignee =
      args.assignee !== undefined ? await resolveAssignee(ctx, me, args.assignee) : undefined;
    const label =
      args.label !== undefined
        ? (await resolveLabelsByName(ctx, workspaceId, [args.label]))[0]!
        : null;
    const limit = Math.max(1, Math.min(MAX_LIST_LIMIT, Math.floor(args.limit ?? LIST_LIMIT)));

    // Walk the narrowest newest-first index the filters allow, then filter in code and stop at
    // `limit`: a space's issues, else an assignee's, else the workspace's.
    const matches: Doc<"issues">[] = [];
    const newestFirst = space
      ? ctx.db
          .query("issues")
          .withIndex("by_space_and_updated", (q) => q.eq("spaceId", space._id))
          .order("desc")
      : assignee
        ? ctx.db
            .query("issues")
            .withIndex("by_assignee_and_updated", (q) => q.eq("assigneeId", assignee._id))
            .order("desc")
        : ctx.db
            .query("issues")
            .withIndex("by_workspace_and_updated", (q) => q.eq("workspaceId", workspaceId))
            .order("desc");
    for await (const issue of newestFirst) {
      if (issue.workspaceId !== workspaceId) continue;
      if (space && issue.spaceId !== space._id) continue;
      if (project !== undefined && issue.projectId !== (project?._id ?? undefined)) continue;
      if (status && issue.statusId !== status._id) continue;
      if (args.category && issue.statusCategory !== args.category) continue;
      if (assignee !== undefined && issue.assigneeId !== (assignee?._id ?? undefined)) continue;
      if (label && !issue.labelIds.includes(label._id)) continue;
      if (args.priority !== undefined && issue.priority !== args.priority) continue;
      matches.push(issue);
      if (matches.length >= limit) break;
    }
    const names = await namer(ctx, workspaceId);
    const rows = await Promise.all(matches.map((issue) => names.row(issue)));
    return stamp(rows, apiToken, args.resource);
  },
});

/**
 * What a chef's token may not do to an issue directly, because it would go around its station and
 * limit: take one by assigning it (that's `claim_issue`), or move it past Todo (that's `hand_over`, also
 * for Done when the chef may merge).
 */
function checkChefWrite(
  me: Doc<"members">,
  change: { status?: Doc<"statuses"> | null; assignee?: Doc<"members"> | null },
) {
  if (!isChef(me)) return;
  if (change.assignee && isChef(change.assignee)) {
    fail(
      "CHEFS_CANT",
      change.assignee._id === me._id
        ? "Chefs don't assign themselves. Take an issue with claim_issue."
        : "Only a person can assign an issue to a chef.",
    );
  }
  const category = change.status?.category;
  if (category && category !== "backlog" && category !== "unstarted") {
    fail(
      "CHEFS_CANT",
      `Chefs don't move issues to ${change.status!.name} themselves. claim_issue starts work and hand_over finishes it. Anything else is for a person.`,
    );
  }
}

/** `create_issue`: a new issue in a space, optionally in one of its projects. */
export const createIssue = mutation({
  args: {
    ...caller,
    space: v.string(),
    project: v.optional(v.string()),
    title: v.string(),
    description: v.optional(v.string()),
    status: v.optional(v.string()),
    priority: v.optional(priority),
    assignee: v.optional(v.string()),
    labels: v.optional(v.array(v.string())),
    dueDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    const workspaceId = me.workspaceId;
    const space = await resolveSpaceByKey(ctx, workspaceId, args.space);
    await requireOwnSpace(ctx, me, space);
    const project =
      args.project !== undefined ? await resolveProjectByName(ctx, space, args.project) : null;
    const status =
      args.status !== undefined ? await resolveStatusByName(ctx, workspaceId, args.status) : null;
    const assignee =
      args.assignee !== undefined ? await resolveAssignee(ctx, me, args.assignee) : null;
    checkChefWrite(me, { status, assignee });
    const labels = await resolveLabelsByName(ctx, workspaceId, args.labels ?? []);
    await checkOwnLabels(ctx, me, labels);
    const { key } = await insertIssue(ctx, asMcp(me), {
      spaceId: space._id,
      projectId: project?._id ?? null,
      title: args.title,
      ...(args.description !== undefined ? { description: args.description } : {}),
      ...(status ? { statusId: status._id } : {}),
      ...(args.priority !== undefined ? { priority: args.priority } : {}),
      ...(assignee ? { assigneeId: assignee._id } : {}),
      labelIds: labels.map((label) => label._id),
      ...(args.dueDate !== undefined ? { dueDate: args.dueDate } : {}),
    });
    return { key, space: space.key, project: project?.name ?? null };
  },
});

/** `create_sub_issue`: a sub-issue under `parent`, in the parent's space and project. */
export const createSubIssue = mutation({
  args: {
    ...caller,
    parent: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    priority: v.optional(priority),
    assignee: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    const parent = await writableIssue(ctx, me, args.parent);
    const assignee =
      args.assignee !== undefined ? await resolveAssignee(ctx, me, args.assignee) : null;
    checkChefWrite(me, { assignee });
    // The shared rule takes space and project from the parent and refuses a parent that is a sub-issue.
    const { issueId, key } = await insertIssue(ctx, asMcp(me), {
      parentId: parent._id,
      title: args.title,
      ...(args.description !== undefined ? { description: args.description } : {}),
      ...(args.priority !== undefined ? { priority: args.priority } : {}),
      ...(assignee ? { assigneeId: assignee._id } : {}),
    });
    const created = (await ctx.db.get("issues", issueId))!;
    const names = await namer(ctx, me.workspaceId);
    const row = await names.row(created);
    return { key, parent: parent.key, space: row.space, project: row.project };
  },
});

/** `add_comment`: a markdown comment, shown under the token's owner, tagged "via MCP". */
export const addComment = mutation({
  args: { ...caller, key: v.string(), body: v.string() },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    const issue = await writableIssue(ctx, me, args.key);
    const commentId = await insertComment(ctx, asMcp(me), issue, args.body);
    return { key: issue.key, commentId };
  },
});

/**
 * `update_issue`: status (through the one status helper); title, description, priority, assignee,
 * labels, project and due date (through the same update helper as the app, one activity row per
 * changed field). Everything is resolved before anything is written,
 * and the mutation is one transaction, so a bad name changes nothing.
 */
export const updateIssue = mutation({
  args: {
    ...caller,
    key: v.string(),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    status: v.optional(v.string()),
    priority: v.optional(priority),
    assignee: v.optional(v.string()),
    addLabels: v.optional(v.array(v.string())),
    removeLabels: v.optional(v.array(v.string())),
    project: v.optional(v.string()),
    dueDate: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    const workspaceId = me.workspaceId;
    const issue = await writableIssue(ctx, me, args.key);
    const {
      title,
      description,
      dueDate,
      status: statusName,
      priority: nextPriority,
      assignee: assigneeName,
      addLabels,
      removeLabels,
      project: projectName,
    } = args;
    if (
      [
        title,
        description,
        dueDate,
        statusName,
        nextPriority,
        assigneeName,
        addLabels,
        removeLabels,
        projectName,
      ].every((value) => value === undefined)
    ) {
      fail(
        "INVALID_INPUT",
        "Nothing to change: give at least one of title, description, status, priority, assignee, addLabels, removeLabels, project or dueDate.",
      );
    }

    const status =
      statusName !== undefined ? await resolveStatusByName(ctx, workspaceId, statusName) : null;
    const assignee =
      assigneeName !== undefined ? await resolveAssignee(ctx, me, assigneeName) : undefined;
    checkChefWrite(me, { status, assignee });
    if (isChef(me) && issue.run && (status || assignee !== undefined)) {
      fail(
        "HELD",
        issue.run.chefId === me._id
          ? `You have ${issue.key}: finish with hand_over or give it back with release_issue.`
          : `Another chef has ${issue.key}, so leave its status and assignee alone.`,
      );
    }
    let labelIds: Id<"labels">[] | undefined;
    if (addLabels !== undefined || removeLabels !== undefined) {
      const add = await resolveLabelsByName(ctx, workspaceId, addLabels ?? []);
      await checkOwnLabels(ctx, me, add);
      const remove = new Set(
        (await resolveLabelsByName(ctx, workspaceId, removeLabels ?? [])).map((label) => label._id),
      );
      labelIds = [...new Set([...issue.labelIds, ...add.map((label) => label._id)])].filter(
        (id) => !remove.has(id),
      );
    }
    let projectId: Id<"projects"> | null | undefined;
    if (projectName !== undefined) {
      const space = await getSpace(ctx, workspaceId, issueSpaceId(issue));
      projectId = (await resolveProjectByName(ctx, space, projectName))?._id ?? null;
    }

    const actor = asMcp(me);
    await applyUpdate(ctx, actor, issue, {
      ...(title !== undefined ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(dueDate !== undefined ? { dueDate } : {}),
      ...(nextPriority !== undefined ? { priority: nextPriority } : {}),
      ...(assignee !== undefined ? { assigneeId: assignee?._id ?? null } : {}),
      ...(labelIds !== undefined ? { labelIds } : {}),
      ...(projectId !== undefined ? { projectId } : {}),
    });
    if (status) await changeStatus(ctx, actor, (await ctx.db.get("issues", issue._id))!, status);

    const names = await namer(ctx, workspaceId);
    return names.row((await ctx.db.get("issues", issue._id))!);
  },
});

// ---------------------------------------------------------------------------------------------
// Orientation and search
// ---------------------------------------------------------------------------------------------

/**
 * `get_workspace`: everything an agent needs to orient itself in one call: spaces (archived ones
 * flagged) with their active projects, statuses in order, labels and members. All small tables,
 * read through indexes.
 */
export const getWorkspace = query({
  args: caller,
  handler: async (ctx, { token, resource }) => {
    const { member: me, apiToken } = await requireToken(ctx, token, resource);
    const workspaceId = me.workspaceId;
    const [workspace, statuses, labels, members, spaces] = await Promise.all([
      ctx.db.get("workspaces", workspaceId),
      workspaceStatuses(ctx, workspaceId),
      workspaceLabels(ctx, workspaceId),
      workspaceMembers(ctx, workspaceId),
      ctx.db
        .query("spaces")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect(),
    ]);
    const projects = await Promise.all(
      spaces.map((space) =>
        space.archivedAt === undefined ? activeProjects(ctx, space._id) : Promise.resolve([]),
      ),
    );
    const stations = await ctx.db
      .query("chefStations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    const keyOf = new Map(spaces.map((space) => [space._id, space.key]));
    const chefs = (workspace?.chefs ? members.filter(isActiveChef) : []).map((chef) => ({
      name: chef.displayName,
      job: chef.chef.job,
      does: chef.chef.does,
      owner: members.find((member) => member._id === chef.chef.ownerId)?.displayName ?? null,
      paused: chef.chef.pausedAt !== undefined,
      spaces: stations
        .filter((station) => station.chefId === chef._id)
        .flatMap((station) => keyOf.get(station.spaceId) ?? []),
      me: chef._id === me._id,
    }));
    const answer = {
      workspace: workspace?.name ?? null,
      /** What the workspace works on: "product", "client" or "both" (product when never set). */
      mode: modeOf(workspace),
      you: me.displayName,
      spaces: spaces.map((space, index) => ({
        key: space.key,
        name: space.name,
        kind: space.kind ?? "product",
        archived: space.archivedAt !== undefined,
        projects: projects[index]!.map((project) => ({
          name: project.name,
          color: project.color ?? null,
        })),
      })),
      statuses: statuses.map((status) => ({ name: status.name, category: status.category })),
      labels: labels.map((label) => ({ name: label.name, color: label.color })),
      members: members.filter(isPerson).map((member) => ({
        name: member.displayName,
        role: member.role,
        me: member._id === me._id,
      })),
      /** Agents with their own name ("chefs"). Left out unless the workspace uses them. */
      ...(chefs.length ? { chefs } : {}),
    };
    return stamp(answer, apiToken, resource);
  },
});

/** `search_issues`: by key or title words, like the app's palette; exact key first. */
export const searchIssues = query({
  args: {
    ...caller,
    query: v.string(),
    space: v.optional(v.string()),
    project: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { member: me, apiToken } = await requireToken(ctx, args.token, args.resource);
    const workspaceId = me.workspaceId;
    if (args.project !== undefined && args.space === undefined) {
      fail("INVALID_INPUT", "Projects are found by name inside one space: give `space` too.");
    }
    const space =
      args.space !== undefined ? await resolveSpaceByKey(ctx, workspaceId, args.space) : null;
    const project =
      space && args.project !== undefined
        ? await resolveProjectByName(ctx, space, args.project)
        : null;
    const issues = await findIssues(ctx, workspaceId, {
      text: args.query,
      ...(space ? { spaceId: space._id } : {}),
      ...(project ? { projectId: project._id } : {}),
    });
    const names = await namer(ctx, workspaceId);
    const rows = await Promise.all(issues.map((issue) => names.row(issue)));
    return stamp(rows, apiToken, args.resource);
  },
});

// ---------------------------------------------------------------------------------------------
// Spaces, context docs, projects and labels: the same helpers as the app's settings screens.
// Any member can do these in the app, so any member's token can do them here. Deleting things,
// archiving spaces, invites, members, tokens and status edits are deliberately not exposed.
// ---------------------------------------------------------------------------------------------

/** `create_space`: a new space with the starter context doc, like the app's "New space". */
export const createSpace = mutation({
  args: { ...caller, name: v.string(), key: v.string(), kind: v.optional(spaceKind) },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    peopleOnly(me, "create spaces");
    const { key, name, kind } = await insertSpace(ctx, me, {
      name: args.name,
      key: args.key,
      ...(args.kind ? { kind: args.kind } : {}),
    });
    // Without a kind it follows the workspace's mode (a client workspace makes clients).
    return { key, name, kind };
  },
});

/** `update_space`: rename or change kind. The key never changes. */
export const updateSpace = mutation({
  args: {
    ...caller,
    space: v.string(),
    name: v.optional(v.string()),
    kind: v.optional(spaceKind),
  },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    peopleOnly(me, "change spaces");
    if (args.name === undefined && args.kind === undefined) {
      fail("INVALID_INPUT", "Nothing to change: give name or kind. A space's key can't change.");
    }
    const space = await resolveSpaceByKey(ctx, me.workspaceId, args.space);
    await applySpaceUpdate(ctx, space, {
      ...(args.name !== undefined ? { name: args.name } : {}),
      ...(args.kind !== undefined ? { kind: args.kind } : {}),
    });
    const updated = (await ctx.db.get("spaces", space._id))!;
    return { key: updated.key, name: updated.name, kind: updated.kind ?? "product" };
  },
});

/** `update_space_context`: replaces the space's context doc with new markdown. */
export const updateSpaceContext = mutation({
  args: { ...caller, space: v.string(), body: v.string() },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    peopleOnly(me, "rewrite context docs");
    const space = await resolveSpaceByKey(ctx, me.workspaceId, args.space);
    const updatedAt = await saveSpaceContext(ctx, me, space, args.body);
    return { space: space.key, updatedAt: iso(updatedAt), updatedBy: me.displayName };
  },
});

/** A named project of the space; "none" isn't one here. */
async function projectByName(ctx: QueryCtx, space: Doc<"spaces">, name: string): Promise<Project> {
  const project = await resolveProjectByName(ctx, space, name);
  if (!project)
    return fail("INVALID_INPUT", `Name one of ${space.key}'s projects; "none" isn't one.`);
  return project;
}

/** Project colours the app cycles through when you don't pick one (the palette minus gray). */
const PROJECT_COLORS = PALETTE.filter((color) => color !== "gray");

/** `create_project`: a workstream in a space, at the end of its order. */
export const createProject = mutation({
  args: { ...caller, space: v.string(), name: v.string(), color: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    const space = await resolveSpaceByKey(ctx, me.workspaceId, args.space);
    await requireOwnSpace(ctx, me, space);
    const color =
      args.color !== undefined
        ? checkPaletteColor(args.color)
        : PROJECT_COLORS[(await activeProjects(ctx, space._id)).length % PROJECT_COLORS.length]!;
    const { name } = await insertProject(ctx, space, { name: args.name, color });
    return { space: space.key, name, color };
  },
});

/** `update_project`: rename or recolour (`color: null` removes the colour). */
export const updateProject = mutation({
  args: {
    ...caller,
    space: v.string(),
    project: v.string(),
    name: v.optional(v.string()),
    color: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    if (args.name === undefined && args.color === undefined) {
      fail("INVALID_INPUT", "Nothing to change: give name or color.");
    }
    const space = await resolveSpaceByKey(ctx, me.workspaceId, args.space);
    await requireOwnSpace(ctx, me, space);
    const project = await projectByName(ctx, space, args.project);
    await applyProjectUpdate(ctx, project, {
      ...(args.name !== undefined ? { name: args.name } : {}),
      ...(args.color !== undefined
        ? { color: args.color === null ? null : checkPaletteColor(args.color) }
        : {}),
    });
    const updated = (await ctx.db.get("projects", project._id)) as Project;
    return { space: space.key, name: updated.name, color: updated.color ?? null };
  },
});

/**
 * `archive_project`: the project leaves the app's sidebar and pickers; its issues stay in the space
 * with no project (each change logged "via MCP"). `unarchive_project` brings the project back, but
 * not its issues.
 */
export const archiveProject = mutation({
  args: { ...caller, space: v.string(), project: v.string() },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    peopleOnly(me, "archive projects");
    const space = await resolveSpaceByKey(ctx, me.workspaceId, args.space);
    const project = await projectByName(ctx, space, args.project);
    const issuesMoved = await archiveProjectRow(ctx, asMcp(me), project);
    return { space: space.key, project: project.name, archived: true, issuesMoved };
  },
});

/** `create_label`: a workspace label (other tools never create labels on the fly). */
export const createLabel = mutation({
  args: { ...caller, name: v.string(), color: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    const color = args.color !== undefined ? checkPaletteColor(args.color) : "gray";
    const { name } = await insertLabel(ctx, me.workspaceId, { name: args.name, color });
    return { name, color };
  },
});

/**
 * An archived project of the space by name (any case). Names are only unique among active projects,
 * so with two archived namesakes the most recently archived one is meant.
 */
async function archivedProjectByName(ctx: QueryCtx, space: Doc<"spaces">, name: string) {
  const archived = await archivedProjects(ctx, space._id);
  const match = archived.find((project) => nameKey(project.name) === nameKey(name));
  if (match) return match;
  const active = (await activeProjects(ctx, space._id)).find(
    (project) => nameKey(project.name) === nameKey(name),
  );
  if (active) return fail("NOT_ARCHIVED", `${active.name} isn't archived.`);
  const valid = archived.map((project) => project.name);
  return fail(
    "UNKNOWN_PROJECT",
    valid.length
      ? `No archived project "${name.trim()}" in ${space.key}. Archived: ${[...new Set(valid)].join(", ")}.`
      : `${space.key} has no archived projects.`,
  );
}

/**
 * `unarchive_project`: back at the end of the space's order. Issues that lost it when it was
 * archived stay without a project. If an active project now has the same name, give `name` to
 * restore it under a new one.
 */
export const unarchiveProject = mutation({
  args: { ...caller, space: v.string(), project: v.string(), name: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    peopleOnly(me, "restore projects");
    const space = await resolveSpaceByKey(ctx, me.workspaceId, args.space);
    const project = await archivedProjectByName(ctx, space, args.project);
    const { name } = await restoreProject(
      ctx,
      space,
      project,
      args.name !== undefined ? { name: args.name } : {},
    );
    const restored = (await ctx.db.get("projects", project._id)) as Project;
    return { space: space.key, project: name, color: restored.color ?? null, archived: false };
  },
});

// ---------------------------------------------------------------------------------------------
// Issue deletion and status definitions (Kris, 27 Oct 2026: both over MCP, as in the app)
// ---------------------------------------------------------------------------------------------

/**
 * `delete_issue`: the app's hard delete (comments, activity and sub-issues go too). `confirm` must
 * repeat the issue's key, so a delete never happens by accident.
 */
export const deleteIssue = mutation({
  args: { ...caller, key: v.string(), confirm: v.string() },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    peopleOnly(me, "delete issues");
    const issue = await issueByKey(ctx, me.workspaceId, args.key);
    if (args.confirm.trim().toUpperCase() !== issue.key) {
      fail(
        "CONFIRM_MISMATCH",
        `Nothing deleted. To delete ${issue.key} ("${issue.title}"), pass confirm: "${issue.key}".`,
      );
    }
    const removed = await removeIssue(ctx, issue);
    return {
      deleted: issue.key,
      title: issue.title,
      subIssues: removed.subIssues,
      comments: removed.comments,
    };
  },
});

/** A status colour over MCP: a palette name, or "default" for the category's own colour. */
function statusColor(category: Doc<"statuses">["category"], color: string): string {
  if (nameKey(color) === "default") {
    return DEFAULT_STATUSES.find((row) => row.category === category)!.color;
  }
  return checkPaletteColor(color);
}

const statusRow = (status: Doc<"statuses">) => ({
  name: status.name,
  category: status.category,
  color: status.color,
});

/**
 * `update_status`: rename or recolour one of the six statuses (the definition, for everyone).
 * Moving an issue to a status is `update_issue { status }`.
 */
export const updateStatus = mutation({
  args: {
    ...caller,
    status: v.string(),
    name: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    peopleOnly(me, "change statuses");
    if (args.name === undefined && args.color === undefined) {
      fail("INVALID_INPUT", "Nothing to change: give name or color.");
    }
    const status = await resolveStatusByName(ctx, me.workspaceId, args.status);
    await applyStatusUpdate(ctx, status, {
      ...(args.name !== undefined ? { name: args.name } : {}),
      ...(args.color !== undefined ? { color: statusColor(status.category, args.color) } : {}),
    });
    return statusRow((await ctx.db.get("statuses", status._id))!);
  },
});

/** `reorder_statuses`: the six statuses in a new order (list groups and board columns follow). */
export const reorderStatuses = mutation({
  args: { ...caller, statuses: v.array(v.string()) },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    peopleOnly(me, "change statuses");
    const all = await workspaceStatuses(ctx, me.workspaceId);
    const order = await Promise.all(
      args.statuses.map((name) => resolveStatusByName(ctx, me.workspaceId, name)),
    );
    const ids = order.map((status) => status._id);
    if (new Set(ids).size !== ids.length || ids.length !== all.length) {
      fail(
        "INVALID_ORDER",
        `List each status exactly once, in the new order. Statuses: ${all.map((status) => `"${status.name}"`).join(", ")}.`,
      );
    }
    await applyStatusOrder(ctx, me.workspaceId, ids);
    return (await workspaceStatuses(ctx, me.workspaceId)).map(statusRow);
  },
});

// ---------------------------------------------------------------------------------------------
// Chefs (spec "Chefs"): what an agent with its own token uses to find, take and finish work
// ---------------------------------------------------------------------------------------------

const MAX_READY = 10;
async function lastReviewNotes(ctx: QueryCtx, issueId: Id<"issues">) {
  const runs = await ctx.db
    .query("runs")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .order("desc")
    .take(5);
  return runs.find((run) => run.kind === "review" && run.state === "finished")?.summary ?? null;
}

/** What a person last wrote on an issue: why they sent it back. */
async function lastPersonComment(ctx: QueryCtx, issueId: Id<"issues">) {
  const comments = await ctx.db
    .query("comments")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .order("desc")
    .take(10);
  for (const comment of comments) {
    const author = await ctx.db.get("members", comment.authorId);
    if (author && isPerson(author)) return comment.body;
  }
  return null;
}

/**
 * The half of `check_in` that writes: this chef's agent really runs. The app shows it and trusts it (a chef
 * that never checked in doesn't review or merge anything), so connecting alone doesn't count.
 */
export const markCheckIn = mutation({
  args: caller,
  handler: async (ctx, { token, resource }) => {
    const { apiToken } = await requireChefToken(ctx, token, resource);
    await markAgentRuns(ctx, apiToken, Date.now());
  },
});

/**
 * Whether a chef's agent has something to do, for the loop that starts it (POST /api/chef/work). It's asked up
 * to every minute, so it answers from data alone and Convex can keep the answer until that changes. `from` is
 * when it's time for it, which the caller compares with its clock; null when there's nothing. `activeAt`: when
 * anything last happened where the chef works, which says how soon to ask again.
 */
export const chefWork = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const { chef, apiToken } = await requireChefToken(ctx, token);
    const desk = await chefDesk(ctx, chef);
    const [poll, queue, ...latest] = await Promise.all([
      lastPoll(ctx, apiToken),
      chefQueue(ctx, desk),
      ...desk.stations.map((station) =>
        ctx.db
          .query("issues")
          .withIndex("by_space_and_updated", (q) => q.eq("spaceId", station.spaceId))
          .order("desc")
          .first(),
      ),
    ]);
    const asked = {
      polledAt: poll.polledAt ?? null,
      looksAt: poll.looksAt ?? null,
      // Its own agent counts too: somebody just started it, or is about to look at what it did.
      activeAt: Math.max(
        apiToken.checkedInAt ?? apiToken._creationTime,
        ...latest.map((issue) => issue?.updatedAt ?? 0),
      ),
    };
    const steps = chefSteps(desk, queue);
    if (steps.length === 0) return { from: null, reason: null, ...asked };
    const first = steps.reduce((best, step) => (step.from < best.from ? step : best));
    const reason = `${first.why}:${first.id}`;
    const { wokeAt, wokeFor } = poll;
    // Woken for this before and nothing came of it: something is wrong with the agent, so not every minute.
    const inVain =
      wokeAt !== undefined && wokeFor === reason && !(await movedSince(ctx, desk, wokeAt));
    return {
      from: inVain ? Math.max(first.from, wokeAt + WAKE_RETRY_MS) : first.from,
      reason,
      ...asked,
    };
  },
});

/**
 * What came of asking: a sign of life, and either what the agent is being started for (`reason`) or when the
 * loop asks again (`looksAt`).
 */
export const markPoll = mutation({
  args: { token: v.string(), reason: v.optional(v.string()), looksAt: v.optional(v.number()) },
  handler: async (ctx, { token, reason, looksAt }) => {
    const { apiToken } = await requireChefToken(ctx, token);
    const now = Date.now();
    const failingSince = (await lastPoll(ctx, apiToken)).failingSince ?? now;
    await savePoll(ctx, apiToken, {
      polledAt: now,
      looksAt,
      ...(reason !== undefined ? { wokeAt: now, wokeFor: reason, failingSince } : {}),
    });
  },
});

/**
 * `check_in`: the first thing a chef calls each time it wakes. Everything it needs to carry on without
 * remembering anything: its rules and settings, what it has, what came back, and what it could take next.
 */
export const checkIn = query({
  args: caller,
  handler: async (ctx, { token, resource }) => {
    const { chef, apiToken } = await requireChefToken(ctx, token, resource);
    const workspaceId = chef.workspaceId;
    const now = Date.now();
    const [desk, names, labels, spaces] = await Promise.all([
      chefDesk(ctx, chef),
      namer(ctx, workspaceId),
      workspaceLabels(ctx, workspaceId),
      ctx.db
        .query("spaces")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect(),
    ]);
    const spaceOf = new Map(
      spaces.filter((space) => space.archivedAt === undefined).map((space) => [space._id, space]),
    );
    const stations = desk.stations.filter((station) => spaceOf.has(station.spaceId));
    const labelNames = (ids: Id<"labels">[]) =>
      ids.flatMap((id) => labels.find((label) => label._id === id)?.name ?? []);

    const working = (
      await Promise.all(
        desk.runs.map(async (run) => {
          const issue = await ctx.db.get("issues", run.issueId);
          if (!issue) return null;
          const decisions = (await decisionsOf(ctx, issue._id)).filter(
            (row) =>
              row.askedById === chef._id &&
              row.state !== "withdrawn" &&
              row._creationTime >= run._creationTime,
          );
          return {
            id: run._id,
            key: issue.key,
            title: issue.title,
            ...runRow(run, names.member),
            stalled: isStaleRun(run, now),
            ...(run.kind === "work"
              ? { merging: (await mergePlan(ctx, chef, issue, run)).steps }
              : {}),
            ...(decisions.length
              ? { decisions: decisions.map((row) => decisionRow(row, names.member)) }
              : {}),
          };
        }),
      )
    ).filter((row) => row !== null);

    const reviews = chef.chef.does === "review";
    const queue = await chefQueue(ctx, desk);
    const { toMerge, sentBack, ready } = queue;
    const brief = (issue: Doc<"issues">) => ({
      key: issue.key,
      title: issue.title,
      priority: priorityName(issue.priority),
      labels: labelNames(issue.labelIds),
      ...(issue.assigneeId === chef._id ? { assignedToYou: true } : {}),
      ...(issue.review ? { reviewRound: issue.review.round } : {}),
    });

    const paused = chef.chef.pausedAt !== undefined;
    const free = paused ? 0 : Math.max(0, chef.chef.limit - desk.held);
    const answer = {
      you: {
        name: chef.displayName,
        job: chef.chef.job,
        does: chef.chef.does,
        owner: names.member(chef.chef.ownerId),
        paused,
        limit: chef.chef.limit,
        free,
      },
      next: nextStep(chef, {
        steps: chefSteps(desk, queue).filter((step) => step.from <= now),
        runs: desk.runs,
        keyOf: (run) => working.find((row) => row.id === run._id)?.key ?? "Your issue",
        free,
        paused,
        now,
      }),
      rules: chefRules(chef.chef.does),
      /** What you have now. `answered` means your question was answered: carry on. */
      working: working.map(({ id: _, ...row }) => row),
      /** Yours, approved, and yours to merge. Claim it first; it comes with the steps. */
      ...(toMerge.length
        ? {
            toMerge: await Promise.all(
              toMerge.map(async (issue) => ({
                ...brief(issue),
                branch: (await lastBranch(ctx, issue._id))?.branch ?? null,
              })),
            ),
          }
        : {}),
      /** Yours, but nobody is on it: sent back by a review or a person. Claim it again first. */
      sentBack: await Promise.all(
        sentBack.map(async (issue) => ({
          ...brief(issue),
          branch: (await lastBranch(ctx, issue._id))?.branch ?? null,
          ...(issue.review?.state === "changes"
            ? { reviewNotes: await lastReviewNotes(ctx, issue._id) }
            : { comment: await lastPersonComment(ctx, issue._id) }),
        })),
      ),
      /** What you could claim, best first. */
      ready: ready.slice(0, MAX_READY).map(brief),
      ...(ready.length > MAX_READY ? { moreReady: ready.length - MAX_READY } : {}),
      spaces: stations.map((station) => {
        const space = spaceOf.get(station.spaceId)!;
        return {
          key: space.key,
          name: space.name,
          picksUp: reviews
            ? { from: "In Review, not reviewed yet" }
            : {
                from: names.status(station.statusId),
                ...(station.allLabelIds.length
                  ? { withAllLabels: labelNames(station.allLabelIds) }
                  : {}),
                ...(station.anyLabelIds.length
                  ? { withAnyLabel: labelNames(station.anyLabelIds) }
                  : {}),
              },
          ...(station.brief.trim() ? { brief: station.brief } : {}),
          ...(station.alwaysAsk ? { alwaysAsk: station.alwaysAsk } : {}),
          ...(reviews ? { reviewRounds: reviewRoundsOf(space) } : {}),
        };
      }),
    };
    return stamp(answer, apiToken, resource);
  },
});

const minutes = (ms: number) => {
  const count = Math.max(1, Math.round(ms / 60_000));
  return count < 120 ? `${count} min` : `${Math.round(count / 60)} hours`;
};

/** One line on what to do now, so an agent that just woke up doesn't have to work it out. */
function nextStep(
  chef: Chef,
  desk: {
    /** What it's time for, most pressing first. */
    steps: Step[];
    runs: Doc<"runs">[];
    keyOf: (run: Doc<"runs">) => string;
    free: number;
    paused: boolean;
    now: number;
  },
): string {
  const finish = chef.chef.does === "review" ? "review_issue" : "hand_over";
  const quiet = (run: Doc<"runs">) => minutes(desk.now - run.updatedAt);
  const [step] = desk.steps;
  if (step?.run) {
    const { run, why } = step;
    const key = desk.keyOf(run);
    if (why === "answered") return `${key}: your question was answered. Carry on with it.`;
    if (why === "thread")
      return `${key}: check on the work in its thread, then update_run, ${finish} or release_issue.`;
    return `${key}: the session that had it stopped, there's been nothing for ${quiet(run)}. Call update_run, carry on where it left off${run.branch ? ` (branch ${run.branch})` : ""}, then ${finish} or release_issue.`;
  }

  // A session that wakes while another one is still at it must not start on the same issue.
  const running = desk.runs.find((run) => run.state === "running");
  const busy = running
    ? `${desk.keyOf(running)} was updated ${quiet(running)} ago, so ${running.thread ? "its thread" : "another session of yours"} is on it. Leave it alone. `
    : "";
  switch (step?.why) {
    case "merge":
      return `${busy}Your work was approved and is yours to merge. Claim it from toMerge first.`;
    case "sentBack":
      return `${busy}Something came back to you. Claim it from sentBack first.`;
    case "ready":
      return `${busy}Claim the first issue in ready with claim_issue.`;
  }
  if (desk.paused) return `${busy}You're paused, so take nothing new. Stop here.`;
  if (desk.free === 0) return `${busy}You're at your limit. Stop here.`;
  return `${busy}Nothing to do. Stop here.`;
}

/**
 * `claim_issue`: take an issue, or an error that says why not. The answer is all a chef needs to start: what
 * `get_issue` and `get_space_context` would say, so it doesn't spend two more turns on asking.
 */
export const claimIssue = mutation({
  args: { ...caller, key: v.string() },
  handler: async (ctx, { token, resource, key }) => {
    const chef = await requireChefToWrite(ctx, token, resource);
    const issue = await issueByKey(ctx, chef.workspaceId, key);
    const runId = await claim(ctx, chef, issue);
    const run = (await ctx.db.get("runs", runId))!;
    const station = (await chefDesk(ctx, chef)).stations.find(
      (row) => row.spaceId === issue.spaceId,
    );
    const claimed = (await ctx.db.get("issues", issue._id))!;
    const space = await getSpace(ctx, chef.workspaceId, issueSpaceId(claimed));
    return {
      claimed: issue.key,
      doing: run.merging ? ("merge" as const) : chef.chef.does,
      ...(run.kind === "work" ? { merging: (await mergePlan(ctx, chef, issue, run)).steps } : {}),
      ...(run.branch ? { branch: run.branch } : {}),
      ...(run.previewUrl ? { previewUrl: run.previewUrl } : {}),
      ...(station?.brief.trim() ? { brief: station.brief } : {}),
      ...(station?.alwaysAsk ? { alwaysAsk: station.alwaysAsk } : {}),
      issue: await issueDetail(ctx, chef, claimed),
      spaceContext: await spaceContext(ctx, space),
    };
  },
});

const runDetails = {
  thread: v.optional(v.string()),
  branch: v.optional(v.string()),
  previewUrl: v.optional(v.string()),
  links: v.optional(v.array(v.object({ label: v.string(), url: v.string() }))),
  note: v.optional(v.string()),
};

/** `update_run`: progress, links and a sign of life. */
export const updateRun = mutation({
  args: { ...caller, key: v.string(), ...runDetails },
  handler: async (ctx, { token, resource, key, ...details }) => {
    const chef = await requireChefToWrite(ctx, token, resource);
    const issue = await issueByKey(ctx, chef.workspaceId, key);
    const runId = await patchRun(ctx, chef, issue, details);
    const names = await namer(ctx, chef.workspaceId);
    return { key: issue.key, run: runRow((await ctx.db.get("runs", runId))!, names.member) };
  },
});

/** `hand_over`: the work is done; the issue moves to In Review, or to Done when the chef merged it. */
export const handOver = mutation({
  args: {
    ...caller,
    key: v.string(),
    summary: v.string(),
    merged: v.optional(v.boolean()),
    ...runDetails,
  },
  handler: async (ctx, { token, resource, key, summary, ...details }) => {
    const chef = await requireChefToWrite(ctx, token, resource);
    const issue = await issueByKey(ctx, chef.workspaceId, key);
    await finishRun(ctx, chef, issue, summary, details);
    const names = await namer(ctx, chef.workspaceId);
    return names.row((await ctx.db.get("issues", issue._id))!);
  },
});

/** `release_issue`: give it back unfinished; a person sees why. */
export const releaseIssue = mutation({
  args: { ...caller, key: v.string(), reason: v.string() },
  handler: async (ctx, { token, resource, key, reason }) => {
    const chef = await requireChefToWrite(ctx, token, resource);
    const issue = await issueByKey(ctx, chef.workspaceId, key);
    await giveBack(ctx, chef, issue, reason);
    const names = await namer(ctx, chef.workspaceId);
    return names.row((await ctx.db.get("issues", issue._id))!);
  },
});

/** `review_issue`: the verdict on an issue the chef claimed for review. */
export const reviewIssue = mutation({
  args: {
    ...caller,
    key: v.string(),
    verdict: v.union(v.literal("approved"), v.literal("changes")),
    notes: v.string(),
  },
  handler: async (ctx, { token, resource, key, verdict, notes }) => {
    const chef = await requireChefToWrite(ctx, token, resource);
    const issue = await issueByKey(ctx, chef.workspaceId, key);
    const result = await giveVerdict(ctx, chef, issue, verdict, notes);
    const names = await namer(ctx, chef.workspaceId);
    return { ...result, issue: await names.row((await ctx.db.get("issues", issue._id))!) };
  },
});

/** `ask_decision`: a question only a person can answer. Works with a person's token too. */
export const askDecision = mutation({
  args: {
    ...caller,
    key: v.string(),
    question: v.string(),
    options: v.optional(v.array(v.object({ label: v.string(), detail: v.optional(v.string()) }))),
    recommended: v.optional(v.string()),
    for: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { member: me } = await requireTokenToWrite(ctx, args.token, args.resource);
    const issue = await writableIssue(ctx, me, args.key);
    if (isTerminal(issue.statusCategory)) fail("CLOSED", `${issue.key} is already closed.`);
    let forId: Id<"members"> | undefined;
    if (args.for !== undefined) {
      const person = await resolveAssignee(ctx, me, args.for);
      if (!person || !isPerson(person))
        return fail("NOT_A_PERSON", "A decision is for a person: give a member's name.");
      forId = person._id;
    }
    const recommended =
      args.recommended !== undefined
        ? (args.options ?? []).findIndex((row) => nameKey(row.label) === nameKey(args.recommended!))
        : -1;
    if (args.recommended !== undefined && recommended < 0)
      fail("INVALID_INPUT", "`recommended` has to be the label of one of your options.");
    const decisionId = await insertDecision(ctx, asMcp(me), issue, {
      question: args.question,
      ...(args.options ? { options: args.options } : {}),
      ...(recommended >= 0 ? { recommended } : {}),
      ...(forId ? { forId } : {}),
    });
    const names = await namer(ctx, me.workspaceId);
    return {
      key: issue.key,
      decision: decisionRow((await ctx.db.get("decisions", decisionId))!, names.member),
    };
  },
});

/** `withdraw_decision`: the caller's own question isn't needed any more. */
export const withdrawDecision = mutation({
  args: { ...caller, id: v.string() },
  handler: async (ctx, { token, resource, id }) => {
    const { member: me } = await requireTokenToWrite(ctx, token, resource);
    const decisionId = ctx.db.normalizeId("decisions", id);
    if (!decisionId) return fail("NOT_FOUND", "Decision not found.");
    await closeDecision(ctx, asMcp(me), decisionId);
    return { withdrawn: id };
  },
});
