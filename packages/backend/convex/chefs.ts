import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireMember } from "./lib/auth";
import { avatarValidator } from "./lib/avatar";
import { brand } from "./lib/brand";
import {
  chefStations,
  getChef,
  liveToken,
  MAX_ALWAYS_ASK,
  MAX_BRIEF,
  MAX_CHEFS,
  MAX_LIMIT,
  requireChefManager,
  requireChefsOn,
  revokeChefTokens,
} from "./lib/chefs";
import { fail } from "./lib/errors";
import { defaultStatus, getLabels, getStatus } from "./lib/issues";
import { workspaceMembers } from "./lib/names";
import { isActiveChef, isChef, isPerson, isRetired, type Chef, type MergeRule } from "./lib/rules";
import { chefDesk, chefQueue, handBackAll } from "./lib/runs";
import { getSpace, nameKey } from "./lib/spaces";
import { randomToken, sha256Hex, TOKEN_PREFIX_LENGTH } from "./lib/tokens";
import { cleanName } from "./lib/validate";
import { chefWork, mergeRule } from "./schema";

/**
 * Chefs in the app (spec "Chefs"): any member can create one and becomes its owner; the owner and the
 * workspace owner manage it. Agents never call these: a chef can't change its own settings.
 */

/** Names are unique among everyone who can be assigned: MCP looks people and chefs up by name. */
async function freeName(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  value: string,
  self?: Id<"members">,
) {
  const name = cleanName(value, "The name", 40);
  if (["me", "none"].includes(nameKey(name)))
    fail("INVALID_NAME", `Pick another name than “${name}”.`);
  const taken = (await workspaceMembers(ctx, workspaceId)).some(
    (member) =>
      member._id !== self &&
      (isPerson(member) || isActiveChef(member)) &&
      nameKey(member.displayName) === nameKey(name),
  );
  if (taken) fail("NAME_TAKEN", `There's already someone called ${name} here.`);
  return name;
}

function checkLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
    fail("INVALID_LIMIT", `A chef can hold 1 to ${MAX_LIMIT} issues at once.`);
  return limit;
}

/** Only a chef that does work has anything to merge. */
function checkMerging(name: string, does: "work" | "review", merging?: MergeRule) {
  if (does === "review" && merging && merging !== "person")
    fail("REVIEWS_ONLY", `${name} only reviews, so it has nothing to merge.`);
}

export const create = mutation({
  args: {
    name: v.string(),
    job: v.string(),
    does: chefWork,
    avatar: avatarValidator,
    /** Where it starts working: picks up from the first "unstarted" status with these labels. */
    spaceIds: v.array(v.id("spaces")),
    labelIds: v.optional(v.array(v.id("labels"))),
    brief: v.optional(v.string()),
    alwaysAsk: v.optional(v.string()),
    merging: v.optional(mergeRule),
  },
  handler: async (ctx, args) => {
    const me = await requireMember(ctx);
    await requireChefsOn(ctx, me.workspaceId);
    const members = await workspaceMembers(ctx, me.workspaceId);
    if (members.filter(isActiveChef).length >= MAX_CHEFS)
      fail("TOO_MANY", `You can have up to ${MAX_CHEFS} chefs. Retire one first.`);
    const name = await freeName(ctx, me.workspaceId, args.name);
    checkMerging(name, args.does, args.merging);
    const chefId = await ctx.db.insert("members", {
      workspaceId: me.workspaceId,
      displayName: name,
      role: "member",
      chef: {
        job: cleanName(args.job, "The job", 40),
        does: args.does,
        avatar: args.avatar,
        ownerId: me._id,
        limit: 1,
      },
    });
    for (const spaceId of new Set(args.spaceIds)) {
      await writeStation(ctx, me, chefId, {
        spaceId,
        allLabelIds: args.labelIds ?? [],
        anyLabelIds: [],
        brief: args.brief ?? "",
        alwaysAsk: args.alwaysAsk ?? "",
        merging: args.merging,
      });
    }
    return { chefId, name };
  },
});

export const update = mutation({
  args: {
    chefId: v.id("members"),
    name: v.optional(v.string()),
    job: v.optional(v.string()),
    avatar: v.optional(avatarValidator),
    limit: v.optional(v.number()),
    paused: v.optional(v.boolean()),
    ownerId: v.optional(v.id("members")),
  },
  handler: async (ctx, args) => {
    const me = await requireMember(ctx);
    const chef = await getChef(ctx, me.workspaceId, args.chefId);
    requireChefManager(me, chef);
    if (isRetired(chef)) fail("RETIRED", `${chef.displayName} is retired.`);
    if (args.ownerId) {
      const owner = await ctx.db.get("members", args.ownerId);
      if (!owner || owner.workspaceId !== me.workspaceId || !isPerson(owner))
        fail("NOT_A_PERSON", "A chef belongs to a person in this workspace.");
    }
    await ctx.db.patch("members", chef._id, {
      ...(args.name !== undefined
        ? { displayName: await freeName(ctx, me.workspaceId, args.name, chef._id) }
        : {}),
      chef: {
        ...chef.chef,
        ...(args.job !== undefined ? { job: cleanName(args.job, "The job", 40) } : {}),
        ...(args.avatar ? { avatar: args.avatar } : {}),
        ...(args.limit !== undefined ? { limit: checkLimit(args.limit) } : {}),
        ...(args.ownerId ? { ownerId: args.ownerId } : {}),
        ...(args.paused !== undefined
          ? { pausedAt: args.paused ? (chef.chef.pausedAt ?? Date.now()) : undefined }
          : {}),
      },
    });
  },
});

/**
 * Gone for good: its token stops working, what it was doing goes back in line, its other open issues go to
 * its owner, and it leaves every picker. The row stays, so its name is still on the comments and history it made.
 */
export const retire = mutation({
  args: { chefId: v.id("members") },
  handler: async (ctx, { chefId }) => {
    const me = await requireMember(ctx);
    const chef = await getChef(ctx, me.workspaceId, chefId);
    requireChefManager(me, chef);
    if (isRetired(chef)) return;
    const now = Date.now();
    await revokeChefTokens(ctx, chef._id, now);
    await handBackAll(ctx, me, chef);
    for (const station of await chefStations(ctx, chef._id))
      await ctx.db.delete("chefStations", station._id);
    await ctx.db.patch("members", chef._id, { chef: { ...chef.chef, retiredAt: now } });
  },
});

// ---------------------------------------------------------------------------------------------
// Stations
// ---------------------------------------------------------------------------------------------

type StationInput = {
  spaceId: Id<"spaces">;
  statusId?: Id<"statuses">;
  allLabelIds: Id<"labels">[];
  anyLabelIds: Id<"labels">[];
  brief: string;
  alwaysAsk: string;
  merging?: MergeRule;
};

async function writeStation(
  ctx: MutationCtx,
  me: Doc<"members">,
  chefId: Id<"members">,
  input: StationInput,
) {
  const space = await getSpace(ctx, me.workspaceId, input.spaceId);
  if (space.archivedAt !== undefined) fail("ARCHIVED", `${space.name} is archived.`);
  const status = input.statusId
    ? await getStatus(ctx, me.workspaceId, input.statusId)
    : await defaultStatus(ctx, me.workspaceId);
  if (status.category !== "backlog" && status.category !== "unstarted")
    fail("INVALID_STATUS", "A chef picks up issues nobody has started: Backlog or Todo.");
  if (input.brief.length > MAX_BRIEF)
    fail("TOO_LONG", `A brief can be at most ${MAX_BRIEF.toLocaleString("en")} characters.`);
  if (input.alwaysAsk.length > MAX_ALWAYS_ASK)
    fail("TOO_LONG", `Keep “always ask” under ${MAX_ALWAYS_ASK} characters.`);
  const [all, any] = await Promise.all([
    getLabels(ctx, me.workspaceId, input.allLabelIds),
    getLabels(ctx, me.workspaceId, input.anyLabelIds),
  ]);
  const fields = {
    statusId: status._id,
    allLabelIds: all.map((label) => label._id),
    anyLabelIds: any.map((label) => label._id),
    brief: input.brief,
    alwaysAsk: input.alwaysAsk.trim(),
    merging: input.merging,
  };
  const current = (await chefStations(ctx, chefId)).find((row) => row.spaceId === space._id);
  if (current) await ctx.db.patch("chefStations", current._id, fields);
  else
    await ctx.db.insert("chefStations", {
      workspaceId: me.workspaceId,
      chefId,
      spaceId: space._id,
      ...fields,
    });
}

export const setStation = mutation({
  args: {
    chefId: v.id("members"),
    spaceId: v.id("spaces"),
    statusId: v.optional(v.id("statuses")),
    allLabelIds: v.optional(v.array(v.id("labels"))),
    anyLabelIds: v.optional(v.array(v.id("labels"))),
    brief: v.optional(v.string()),
    alwaysAsk: v.optional(v.string()),
    merging: v.optional(mergeRule),
  },
  handler: async (ctx, { chefId, spaceId, ...changes }) => {
    const me = await requireMember(ctx);
    const chef = await getChef(ctx, me.workspaceId, chefId);
    requireChefManager(me, chef);
    if (isRetired(chef)) fail("RETIRED", `${chef.displayName} is retired.`);
    checkMerging(chef.displayName, chef.chef.does, changes.merging);
    const current = (await chefStations(ctx, chefId)).find((row) => row.spaceId === spaceId);
    await writeStation(ctx, me, chefId, {
      spaceId,
      allLabelIds: [],
      anyLabelIds: [],
      brief: "",
      alwaysAsk: "",
      ...(current
        ? {
            statusId: current.statusId,
            allLabelIds: current.allLabelIds,
            anyLabelIds: current.anyLabelIds,
            brief: current.brief,
            alwaysAsk: current.alwaysAsk,
            merging: current.merging,
          }
        : {}),
      ...Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)),
    });
  },
});

/** The chef stops working in a space. What it has there it can still finish. */
export const removeStation = mutation({
  args: { chefId: v.id("members"), spaceId: v.id("spaces") },
  handler: async (ctx, { chefId, spaceId }) => {
    const me = await requireMember(ctx);
    requireChefManager(me, await getChef(ctx, me.workspaceId, chefId));
    const station = (await chefStations(ctx, chefId)).find((row) => row.spaceId === spaceId);
    if (station) await ctx.db.delete("chefStations", station._id);
  },
});

// ---------------------------------------------------------------------------------------------
// The chef's token
// ---------------------------------------------------------------------------------------------

/** A new token for a chef, shown once. It replaces the one before, which stops working at once. */
export const createToken = action({
  args: { chefId: v.id("members") },
  handler: async (ctx, { chefId }): Promise<{ token: string; tokenPrefix: string }> => {
    const token = randomToken(brand.tokenPrefix);
    const tokenPrefix = token.slice(0, TOKEN_PREFIX_LENGTH);
    await ctx.runMutation(internal.chefs.insertToken, {
      chefId,
      tokenHash: await sha256Hex(token),
      tokenPrefix,
    });
    return { token, tokenPrefix };
  },
});

/** Internal half of `createToken`: the checks and the write. Auth carries over from the action. */
export const insertToken = internalMutation({
  args: { chefId: v.id("members"), tokenHash: v.string(), tokenPrefix: v.string() },
  handler: async (ctx, { chefId, tokenHash, tokenPrefix }) => {
    const me = await requireMember(ctx);
    await requireChefsOn(ctx, me.workspaceId);
    const chef = await getChef(ctx, me.workspaceId, chefId);
    requireChefManager(me, chef);
    if (isRetired(chef)) fail("RETIRED", `${chef.displayName} is retired.`);
    await revokeChefTokens(ctx, chefId, Date.now());
    await ctx.db.insert("apiTokens", {
      userId: me.userId,
      workspaceId: me.workspaceId,
      memberId: chefId,
      name: chef.displayName,
      tokenHash,
      tokenPrefix,
    });
  },
});

export const revokeToken = mutation({
  args: { chefId: v.id("members") },
  handler: async (ctx, { chefId }) => {
    const me = await requireMember(ctx);
    requireChefManager(me, await getChef(ctx, me.workspaceId, chefId));
    await revokeChefTokens(ctx, chefId, Date.now());
  },
});

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

/** What the app shows of a chef's token. `checkedInAt` is null until its agent has run once. */
async function tokenInfo(ctx: QueryCtx, chefId: Id<"members">) {
  const token = await liveToken(ctx, chefId);
  return token ? { tokenPrefix: token.tokenPrefix, checkedInAt: token.checkedInAt ?? null } : null;
}

const MAX_UP_NEXT = 5;

/** What the chef takes next, as check_in would tell it. Nothing while it's paused, retired or turned off. */
async function upNext(ctx: QueryCtx, chef: Chef) {
  if (isRetired(chef)) return { issues: [], more: 0 };
  const { toMerge, sentBack, ready } = await chefQueue(ctx, await chefDesk(ctx, chef));
  const all = [
    ...toMerge.map((issue) => ({ ...issueLink(issue), why: "merge" as const })),
    ...sentBack.map((issue) => ({ ...issueLink(issue), why: "sentBack" as const })),
    ...ready.map((issue) => ({ ...issueLink(issue), why: "ready" as const })),
  ];
  return {
    issues: all.slice(0, MAX_UP_NEXT),
    more: Math.max(0, all.length - MAX_UP_NEXT),
  };
}

const issueLink = (issue: Doc<"issues">) => ({
  _id: issue._id,
  key: issue.key,
  title: issue.title,
  statusId: issue.statusId,
});

async function currentRuns(ctx: QueryCtx, chefId: Id<"members">) {
  const rows = (
    await Promise.all(
      (["running", "waiting", "answered", "givenBack"] as const).map((state) =>
        ctx.db
          .query("runs")
          .withIndex("by_chef_and_state", (q) => q.eq("chefId", chefId).eq("state", state))
          .collect(),
      ),
    )
  ).flat();
  const withIssues = await Promise.all(
    rows.map(async (run) => ({ run, issue: await ctx.db.get("issues", run.issueId) })),
  );
  return withIssues.flatMap(({ run, issue }) =>
    issue ? [{ ...run, issue: issueLink(issue) }] : [],
  );
}

/** What each active chef is doing, for the sidebar and Settings → Chefs. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireMember(ctx);
    const chefs = (await workspaceMembers(ctx, me.workspaceId)).filter(isActiveChef);
    return Promise.all(
      chefs.map(async (chef) => {
        const [runs, token] = await Promise.all([
          currentRuns(ctx, chef._id),
          tokenInfo(ctx, chef._id),
        ]);
        return {
          chefId: chef._id,
          connected: token !== null,
          checkedInAt: token?.checkedInAt ?? null,
          runs: runs.map((run) => ({
            _id: run._id,
            kind: run.kind,
            state: run.state,
            updatedAt: run.updatedAt,
            issue: run.issue,
          })),
        };
      }),
    );
  },
});

/** One chef's page: where it works, its token (never the secret), what it has and what it did. */
export const get = query({
  args: { chefId: v.string() },
  handler: async (ctx, args) => {
    const me = await requireMember(ctx);
    const chefId = ctx.db.normalizeId("members", args.chefId);
    const chef = chefId ? await ctx.db.get("members", chefId) : null;
    if (!chef || chef.workspaceId !== me.workspaceId || !isChef(chef)) return null;
    const [stations, token, next, current, recent] = await Promise.all([
      chefStations(ctx, chef._id),
      tokenInfo(ctx, chef._id),
      upNext(ctx, chef),
      currentRuns(ctx, chef._id),
      ctx.db
        .query("runs")
        .withIndex("by_chef", (q) => q.eq("chefId", chef._id))
        .order("desc")
        .take(30),
    ]);
    const past = await Promise.all(
      recent
        .filter((run) => run.state === "finished" || run.state === "released")
        .slice(0, 15)
        .map(async (run) => ({ run, issue: await ctx.db.get("issues", run.issueId) })),
    );
    return {
      chef,
      canManage: chef.chef.ownerId === me._id || me.role === "owner",
      stations,
      token,
      next,
      current,
      past: past.flatMap(({ run, issue }) => (issue ? [{ ...run, issue: issueLink(issue) }] : [])),
    };
  },
});
